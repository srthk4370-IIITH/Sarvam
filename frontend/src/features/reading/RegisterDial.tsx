import { useEffect, useState } from "react";
import { API, ApiError } from "@/lib/api";
import { local } from "@/lib/local";
import { Choice, Empty, ErrorLine, Ink, cx } from "../kit";
import type { FeatureProps } from "../types";
import { LangPick, useAction, useTargetLanguage } from "./lib";

type Mode = "formal" | "modern-colloquial" | "classic-colloquial" | "code-mixed";
type Out = { passages: { start: number; text: string }[] };

/** Languages Mayura translates into with tones (English excluded: tones are for Indian languages). */
const TONED = ["bn-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"];
const STOPS: { id: Mode; label: string; hint: string }[] = [
  { id: "formal", label: "Formal", hint: "Careful, bookish language." },
  { id: "classic-colloquial", label: "Classic", hint: "Spoken, with an older flavour." },
  { id: "modern-colloquial", label: "Modern", hint: "The way people talk now." },
  { id: "code-mixed", label: "Mixed", hint: "English words left where friends would leave them." },
];

async function turn(bookId: string, body: object): Promise<Out> {
  const res = await fetch(`${API}/books/${bookId}/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => {
    throw new ApiError("Can't reach the server. Is the backend running?", 0);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(typeof data.detail === "string" ? data.detail : `Request failed (${res.status}).`, res.status);
  return data as Out;
}

/** TR1: the current page in your language, in the tone you choose, in its own script or roman. */
export default function RegisterDial({ bookId, book, chapter, page }: FeatureProps) {
  const source = book?.language ?? "en-IN";
  const [picked, setLang] = useTargetLanguage(source);
  const lang = TONED.includes(picked) && picked !== source ? picked : TONED.find((c) => c !== source)!;
  const [mode, setMode] = useState<Mode>(() => local.get<Mode>("register", "modern-colloquial"));
  const [roman, setRoman] = useState(() => local.get<boolean>("registerRoman", false));
  const call = useAction<Out>();
  const { run, setData } = call;
  const fetchPage = () => {
    setData(null);
    if (bookId) void run(() => turn(bookId, { chapter, page, language: lang, mode, roman }));
  };
  useEffect(fetchPage, [bookId, chapter, page, lang, mode, roman, run, setData]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bookId) return <Empty>Open a book, then hear its page the way you would say it.</Empty>;
  return (
    <div className="space-y-4">
      <LangPick value={lang} onChange={setLang} exclude="en-IN" label="Into" />
      {!TONED.includes(picked) && <p className="text-xs text-ivory-3">Tones apply to Indian languages, so the page is shown in one of those.</p>}
      <Choice id="register" value={mode} onChange={(v) => (setMode(v), local.set("register", v))} options={STOPS} />
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-ivory-3">{STOPS.find((s) => s.id === mode)?.hint}</p>
        <button
          type="button"
          aria-pressed={roman}
          onClick={() => (setRoman(!roman), local.set("registerRoman", !roman))}
          className={cx("readout shrink-0 rounded-full border px-3 py-1", roman ? "border-maroon-3/60 bg-maroon/20 text-ivory" : "border-line-2 hover:text-ivory")}
        >
          ROMAN LETTERS
        </button>
      </div>
      {call.busy && <Ink label="saying it another way…" />}
      {call.error && <ErrorLine onRetry={fetchPage}>{call.error}</ErrorLine>}
      {call.data && !call.busy && (
        <div className="space-y-4 font-serif text-[17px] leading-relaxed text-ivory">
          {call.data.passages.map((p) => (
            <p key={p.start}>{p.text}</p>
          ))}
        </div>
      )}
    </div>
  );
}
