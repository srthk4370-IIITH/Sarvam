import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { memoryApi, type Fact } from "@/lib/api-memory";
import { useT } from "@/i18n";

const LABELS: Record<string, string> = {
  city: "City",
  reading_time: "You like to read",
  goal: "Your goal",
  talk_language: "You talk in",
};
const LANGS: [string, string][] = [
  ["en-IN", "English"], ["hi-IN", "हिन्दी"], ["bn-IN", "বাংলা"], ["gu-IN", "ગુજરાતી"], ["kn-IN", "ಕನ್ನಡ"],
  ["ml-IN", "മലയാളം"], ["mr-IN", "मराठी"], ["od-IN", "ଓଡ଼ିଆ"], ["pa-IN", "ਪੰਜਾਬੀ"], ["ta-IN", "தமிழ்"], ["te-IN", "తెలుగు"],
];
const isLanguage = (key: string) => key === "talk_language" || key === "reading_language";

/** Everything the app has noted about the reader, grouped, editable and deletable. */
export default function MemoryPage() {
  const t = useT();
  const [params, setParams] = useSearchParams();
  const asking = params.get("ask");
  const [facts, setFacts] = useState<Fact[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    memoryApi.list().then(setFacts).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  const save = async (key: string, value: string, source: "settings" | "asked" = "settings") => {
    setError("");
    try {
      await memoryApi.put(key, value, source);
      if (asking === key) setParams({}, { replace: true });
      load();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };
  const remove = (id: string) => memoryApi.remove(id).then(load).catch((e) => setError(e.message));

  const groups = [...new Set((facts ?? []).map((f) => f.group ?? ""))].sort().reverse();

  return (
    <main className="mx-auto w-full max-w-2xl px-6 pt-10 pb-28">
      <Link to="/you" className="text-sm underline opacity-70">{t("common.back", "Back")}</Link>
      <h1 className="mt-4 font-serif text-4xl">{t("memory.title", "What we remember")}</h1>
      <p className="mt-2 opacity-75">
        {t("memory.about", "Noted from what you say, so answers feel like yours. Change or delete anything. Health, religion, caste, politics, money and relationships are never kept.")}
      </p>

      {error && (
        <p role="alert" className="mt-4 rounded-lg border border-current/30 p-3">
          {error} <button type="button" onClick={load} className="underline">{t("common.try_again", "Try again")}</button>
        </p>
      )}

      {(asking === "city" || asking === "talk_language") && (
        <section className="mt-6 rounded-2xl border border-current/30 p-4">
          <h2 className="font-serif text-xl">{t(`memory.label.${asking}`, LABELS[asking])}</h2>
          <Editor key={asking} fkey={asking} initial="" onSave={(v) => save(asking, v, "asked")} />
        </section>
      )}

      {!facts && !error && <div className="mt-8 h-24 animate-pulse rounded-2xl bg-current/10" aria-label={t("common.loading", "Loading")} />}
      {facts?.length === 0 && (
        <p className="mt-8 opacity-75">{t("memory.empty", "Nothing yet. Mention your city or what you enjoy while asking about a book, and it will show up here.")}</p>
      )}
      {groups.map((group) => (
        <section key={group} className="mt-8">
          <h2 className="font-serif text-2xl">{t(`memory.group.${group}`, group)}</h2>
          <ul className="mt-2 divide-y divide-current/15">
            {(facts ?? []).filter((f) => (f.group ?? "") === group).map((f) => (
              <Row key={f.id} fact={f} onSave={(v) => save(f.key, v)} onRemove={() => remove(f.id)} />
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}

function Row({ fact, onSave, onRemove }: { fact: Fact; onSave: (v: string) => Promise<boolean>; onRemove: () => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const shown = isLanguage(fact.key) ? (LANGS.find(([c]) => c === fact.value)?.[1] ?? fact.value) : fact.value;
  return (
    <li className="py-3">
      <div className="text-xs uppercase opacity-60">{t(`memory.label.${fact.key}`, fact.label)}</div>
      {editing ? (
        <Editor fkey={fact.key} initial={fact.value} onSave={async (v) => { if (await onSave(v)) setEditing(false); }} onCancel={() => setEditing(false)} />
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 break-words">{shown}</span>
          <span className="flex shrink-0 gap-3 text-sm">
            <button type="button" onClick={() => setEditing(true)} className="underline">{t("common.edit", "Edit")}</button>
            <button type="button" onClick={onRemove} className="underline">{t("common.delete", "Delete")}</button>
          </span>
        </div>
      )}
    </li>
  );
}

function Editor({ fkey, initial, onSave, onCancel }: { fkey: string; initial: string; onSave: (v: string) => unknown; onCancel?: () => void }) {
  const t = useT();
  const [value, setValue] = useState(initial || (isLanguage(fkey) ? "en-IN" : ""));
  const field = "min-w-0 flex-1 rounded-lg border border-current/30 bg-transparent px-3 py-2";
  return (
    <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) void onSave(value.trim()); }}>
      {isLanguage(fkey) ? (
        <select aria-label={fkey} value={value} onChange={(e) => setValue(e.target.value)} className={field}>
          {LANGS.map(([code, name]) => <option key={code} value={code} className="text-black">{name}</option>)}
        </select>
      ) : (
        <input autoFocus aria-label={LABELS[fkey] ?? fkey} value={value} maxLength={80} onChange={(e) => setValue(e.target.value)} className={field} />
      )}
      <button type="submit" className="rounded-lg border border-current/40 px-3">{t("common.save", "Save")}</button>
      {onCancel && <button type="button" onClick={onCancel} className="text-sm underline">{t("common.cancel", "Cancel")}</button>}
    </form>
  );
}
