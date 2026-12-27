import { motion } from "motion/react";
import { Lock } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type CodexEntry, type WordMeaning } from "@/lib/api-fiction";
import { Count, Scramble } from "@/ui/fx";
import { Block, Choice, Empty, Kicker, Loaded, Outside, spring, useLoad } from "../kit";
import type { FeatureProps } from "../types";

type Filter = "all" | "locked" | "unlocked";

/** FS1: terms of this world stay locked until the book itself explains them. */
export default function LoreCodex({ bookId, position, language }: FeatureProps) {
  const state = useLoad(() => fictionApi.codex(bookId, position), [bookId, position]);
  const [filter, setFilter] = useState<Filter>("all");
  return (
    <Loaded state={state} label="reading the world chapter by chapter…">
      {(d) => {
        const entries = d.entries.filter((e) => filter === "all" || e.state === filter);
        return (
          <Block
            kicker="LORE CODEX"
            title="Words of this world"
            aside={
              <div className="text-right">
                <span className="font-mono text-2xl text-ivory">
                  <Count value={d.counts.unlocked} />
                  <span className="text-ivory-3">/{d.counts.unlocked + d.counts.locked}</span>
                </span>
                <Kicker>explained</Kicker>
              </div>
            }
          >
            <Choice id="codex" value={filter} onChange={setFilter} options={[{ id: "all", label: "All" }, { id: "locked", label: "Locked" }, { id: "unlocked", label: "Explained" }]} />
            {!entries.length && <Empty>Strange names and made-up words gather here as you meet them.</Empty>}
            <div className="grid gap-2 sm:grid-cols-2">
              {entries.map((e, i) => (
                <Entry key={e.term} e={e} i={i} bookId={bookId} language={language} />
              ))}
            </div>
          </Block>
        );
      }}
    </Loaded>
  );
}

function Entry({ e, i, bookId, language }: { e: CodexEntry; i: number; bookId: string; language: string }) {
  const [peek, setPeek] = useState<WordMeaning | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const locked = e.state === "locked";
  const delay = Math.min(i, 10) * 0.04;
  async function look() {
    setBusy(true);
    setErr("");
    try {
      setPeek(await fictionApi.word(bookId, e.term, e.first_pos, language));
    } catch (x) {
      setErr(errorText(x));
    } finally {
      setBusy(false);
    }
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ ...spring, delay }}
      className={`rounded-xl border p-3 ${locked ? "border-dashed border-line-2" : "border-line-2 bg-white/[0.03]"}`}
    >
      <div className="flex items-center gap-2">
        <span className={`font-serif text-lg ${locked ? "text-ivory-3" : "text-ivory"}`}>{locked ? e.term : <Scramble text={e.term} delay={delay * 1000} duration={900} />}</span>
        {locked && <Lock size={11} className="text-ivory-3" />}
      </div>
      <Kicker>{`${e.kind} · met ch ${e.first_chapter}${e.explained_chapter != null ? ` · explained ch ${e.explained_chapter}` : ""}`}</Kicker>
      {!locked ? (
        <motion.div initial={{ opacity: 0, filter: "blur(8px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} transition={{ delay: delay + 0.4, duration: 0.6 }}>
          <p className="mt-2 font-serif text-[15px] leading-relaxed text-ivory-2">{e.meaning}</p>
          {!!e.members?.length && <p className="readout mt-1">{e.members.join(" · ")}</p>}
        </motion.div>
      ) : peek ? (
        <div className="mt-2 space-y-1">
          <Outside>DICTIONARY</Outside>
          <p className="font-serif text-[15px] text-ivory-2">{peek.meaning}</p>
          {peek.meaning_translated && <p className="text-sm text-ivory-3">{peek.meaning_translated}</p>}
        </div>
      ) : (
        <div className="mt-2">
          <p aria-hidden className="truncate font-mono text-xs tracking-widest text-ivory-3/40">▒▒▒ ▒▒▒▒▒ ▒▒ ▒▒▒▒</p>
          <p className="text-xs text-ivory-3">The book hasn't explained this yet.</p>
          <button disabled={busy} onClick={() => void look()} className="readout mt-1 hover:text-ivory">
            {busy ? "LOOKING…" : "PEEK IN A DICTIONARY"}
          </button>
          {err && <p className="text-xs text-maroon-3">{err}</p>}
        </div>
      )}
    </motion.div>
  );
}
