import { Copy, Download } from "lucide-react";
import { useState } from "react";
import { nfApi, type Edition, type Rule, type RuleVerdict } from "@/lib/api-nonfiction";
import { errorText } from "@/lib/api";
import { Count } from "@/ui/fx";
import type { FeatureProps } from "../types";
import { Button, Card, Empty, ErrorLine, Field, Kicker, Loaded, Reveal, cx, useLoad } from "../kit";
import { Quoted, Scope } from "./bits";

export default function Rulebook({ bookId, position, chapter, onJump }: FeatureProps) {
  const [all, setAll] = useState(false);
  const [own, setOwn] = useState("");
  const [err, setErr] = useState("");
  const [edition, setEdition] = useState<Edition | null>(null);
  const [making, setMaking] = useState(false);
  const state = useLoad(() => nfApi.rulebook(bookId, position, all ? null : chapter), [bookId, position, chapter, all]);
  const d = state.data;
  const kept = d ? d.rules.filter((r) => r.verdict === "keep" || r.verdict === "tweak").length + d.own.length : 0;
  const setRule = (id: string, patch: Partial<Rule>) => state.setData((x) => x && { ...x, rules: x.rules.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

  const addOwn = async () => {
    if (!own.trim()) return;
    setErr("");
    try {
      const r = await nfApi.addRule(bookId, own, position);
      state.setData((x) => x && { ...x, own: [...x.own, r] });
      setOwn("");
    } catch (e) {
      setErr(errorText(e));
    }
  };
  const make = async () => {
    setMaking(true);
    setErr("");
    try {
      setEdition(await nfApi.makeEdition(bookId, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setMaking(false);
    }
  };

  return (
    <div className="space-y-4">
      <Scope id="rules" all={all} onChange={setAll} />
      <p className="readout"><Count value={kept} className="text-maroon-3" /> in your edition</p>
      <Loaded state={state} label="finding the rules the author gives…">
        {(data) => (
          <div className={cx("space-y-3", state.loading && "opacity-50")}>
            {!data.rules.length && <Empty>No rules in this part. When the author gives one, you decide whether to keep it.</Empty>}
            {data.rules.map((r, i) => <RuleCard key={r.id} i={i} r={r} bookId={bookId} onJump={onJump} onChange={(p) => setRule(r.id, p)} />)}
            <Card tone="yours">
              <div className="space-y-2">
                <Kicker tone="accent">Your own rules</Kicker>
                {data.own.map((r) => <p key={r.id} className="font-serif text-[15px] text-ivory">— {r.my_words}</p>)}
                <Field value={own} onChange={(v) => setOwn(v.slice(0, 300))} onSubmit={() => void addOwn()} placeholder="A rule of your own" />
                <Button onClick={() => void addOwn()} disabled={!own.trim()}>Add rule</Button>
              </div>
            </Card>
            {err && <ErrorLine>{err}</ErrorLine>}
            <Button tone="wax" onClick={make} disabled={making || kept === 0}>{making ? "Arranging your rules…" : edition ? "Remake my edition" : "Make my edition"}</Button>
            {edition && <Page key={edition.made + edition.title} e={edition} bookId={bookId} />}
          </div>
        )}
      </Loaded>
    </div>
  );
}

const VERDICTS: { id: RuleVerdict; label: string }[] = [
  { id: "keep", label: "Keep" },
  { id: "tweak", label: "Tweak" },
  { id: "drop", label: "Drop" },
];

function RuleCard({ r, i, bookId, onJump, onChange }: { r: Rule; i: number; bookId: string; onJump: (p: number) => void; onChange: (p: Partial<Rule>) => void }) {
  const [words, setWords] = useState(r.my_words);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(false);
  const save = async (verdict: RuleVerdict) => {
    setErr("");
    if (verdict === "tweak" && !words.trim()) return onChange({ verdict }); // show the field; saved once they write
    const my = verdict === "tweak" ? words : "";
    try {
      await nfApi.setVerdict(bookId, r.id, verdict, my);
      onChange({ verdict, my_words: my });
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <Card i={i}>
      <div className={cx("space-y-2", r.verdict === "drop" && "opacity-60")}>
        <button onClick={() => setOpen(!open)} aria-expanded={open} className={cx("block text-left font-serif text-[17px] text-ivory", r.verdict === "drop" && "line-through")}>{r.rule}</button>
        {open && <Quoted evidence={r.evidence} onJump={onJump} />}
        <div role="radiogroup" aria-label="Your verdict" className="flex gap-1">
          {VERDICTS.map((v) => (
            <button key={v.id} role="radio" aria-checked={r.verdict === v.id} onClick={() => void save(v.id)} className={cx("flex-1 rounded-full border px-3 py-1 text-xs transition-colors", r.verdict === v.id ? "border-maroon bg-maroon text-ivory" : "border-line-2 text-ivory-3 hover:text-ivory")}>{v.label}</button>
          ))}
        </div>
        {r.verdict === "tweak" && (
          <div onBlur={() => words.trim() && void save("tweak")}>
            <Field value={words} onChange={(v) => setWords(v.slice(0, 300))} onSubmit={() => words.trim() && void save("tweak")} placeholder="Say it your way" />
          </div>
        )}
        {err && <ErrorLine>{err}</ErrorLine>}
      </div>
    </Card>
  );
}

function Page({ e, bookId }: { e: Edition; bookId: string }) {
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const ids = e.groups.flatMap((g) => g.rules.map((r) => r.id));
  return (
    <Reveal show>
      <article className="space-y-4 rounded-xl border border-line-2 bg-room-2 px-5 py-6">
        <header className="text-center">
          <Kicker>{`My edition · ${e.book}`}</Kicker>
          <h3 className="mt-2 font-serif text-3xl text-ivory">{e.title}</h3>
          <p className="readout mt-1">{e.reader ? `Kept by ${e.reader} · ` : ""}{e.made}</p>
        </header>
        {e.groups.map((g) => (
          <section key={g.heading} className="space-y-2">
            <Kicker>{g.heading}</Kicker>
            {g.rules.map((r) => (
              <p key={r.id} className="flex gap-3 font-serif text-[16px] text-ivory">
                <span className="readout pt-1">{ids.indexOf(r.id) + 1}</span>
                <span>{r.text}{r.source !== "book" && <span className="readout ml-2 text-maroon-3">{r.source === "mine" ? "mine" : "my version"}</span>}</span>
              </p>
            ))}
          </section>
        ))}
        {e.dropped.length > 0 && (
          <section>
            <Kicker>Left out on purpose</Kicker>
            {e.dropped.map((d) => <p key={d} className="font-serif text-[14px] text-ivory-3 line-through">{d}</p>)}
          </section>
        )}
        <div className="flex gap-4">
          <a href={nfApi.editionTxtUrl(bookId)} download className="readout inline-flex items-center gap-1 hover:text-ivory"><Download size={11} /> DOWNLOAD .TXT</a>
          <button onClick={() => void navigator.clipboard.writeText(e.text).then(() => setCopied(true), () => setErr("Couldn't copy."))} className="readout inline-flex items-center gap-1 hover:text-ivory"><Copy size={11} /> {copied ? "COPIED" : "COPY TEXT"}</button>
        </div>
        {err && <ErrorLine>{err}</ErrorLine>}
      </article>
    </Reveal>
  );
}
