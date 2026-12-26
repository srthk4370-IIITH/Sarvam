"use client";

import { AnimatePresence, motion } from "motion/react";
import { Pin, Scale, Trash2 } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type Clue, type FairPlay, type Replay } from "@/lib/api-fiction";
import { Dots, ErrorNote, cx, ease } from "@/components/ui";
import { Empty, INK, LoadState, Panel, Stat, useLoad } from "./instrument";

// ---------- M1 clue tracker + M4 fair-play check ----------

/**
 * M1 Clue tracker: clues YOU pin (your note, optionally the exact words and who it points at), laid
 * along the book's timeline in vermilion. M4 Fair-play check (after a reveal): which earlier passages
 * really pointed to the answer, drawn under the line; gold where you'd pinned it, grey where you missed it.
 * Pass `selection` (text the reader selected on the page) to prefill the quoted words.
 * Mount: Brain page / lens panel; fair-play also after a whodunit envelope opens. Registry: `clue_board`.
 */
export function ClueBoard({
  bookId,
  position,
  selection,
  onJump,
}: {
  bookId: string;
  position: number;
  selection?: string;
  onJump?: (position: number) => void;
}) {
  const { data, setData, state, error, reload } = useLoad(() => fictionApi.clues(bookId, position), [bookId, position]);
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState(selection ?? "");
  const [suspect, setSuspect] = useState("");
  const [fair, setFair] = useState<FairPlay | null>(null);
  const [fairState, setFairState] = useState<"idle" | "loading">("idle");
  const [err, setErr] = useState("");
  const [hover, setHover] = useState<string | null>(null);

  async function add() {
    if (!note.trim()) return;
    try {
      const c = await fictionApi.addClue(bookId, note.trim(), position, quote.trim() || undefined, suspect.trim() || undefined);
      setData([...(data ?? []), c]);
      setNote("");
      setQuote("");
    } catch (e) {
      setErr(errorText(e));
    }
  }

  async function fairPlay() {
    setFairState("loading");
    setErr("");
    try {
      setFair(await fictionApi.fairPlay(bookId, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setFairState("idle");
    }
  }

  const clues = data ?? [];
  const W = 720;
  const H = fair ? 150 : 90;
  const mid = 56;
  const x = (p: number) => 16 + (p / Math.max(position, 1)) * (W - 32);
  const active = clues.find((c) => c.id === hover);

  return (
    <Panel
      kicker="clues"
      title="What you've noticed"
      readout={data && (
        <>
          <Stat n={clues.length} label="pinned by you" own />
          {fair && <Stat n={fair.pointed} label="clues the book laid" />}
        </>
      )}
      actions={
        <button onClick={fairPlay} disabled={fairState === "loading"} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1 text-xs text-text-2 transition hover:text-text disabled:opacity-50">
          <Scale size={12} /> Fair-play check
        </button>
      }
    >
      <LoadState state={state} error={error} label="Laying out your clues…" what="Clue tracker" onRetry={reload} />
      {fairState === "loading" && <Dots label="Going back through what you read before the reveal…" />}
      {err && <ErrorNote>{err}</ErrorNote>}

      {data && (clues.length > 0 || fair) && (
        <svg viewBox={`0 0 ${W} ${H}`} className="my-2 w-full" role="img" aria-label="Your clues along the book">
          <line x1={16} x2={W - 16} y1={mid} y2={mid} stroke={INK.line2} />
          <line x1={x(position)} x2={x(position)} y1={mid - 30} y2={mid + 8} stroke={INK.own} strokeOpacity={0.5} strokeDasharray="2 3" />
          {clues.map((c) => (
            <g key={c.id} onMouseEnter={() => setHover(c.id)} onMouseLeave={() => setHover(null)} onClick={() => onJump?.(c.position)} style={{ cursor: "pointer" }}>
              <line x1={x(c.position)} x2={x(c.position)} y1={mid} y2={mid - 22} stroke={INK.own} strokeWidth={1} />
              <circle cx={x(c.position)} cy={mid - 24} r={hover === c.id ? 5 : 3.5} fill={INK.own} />
            </g>
          ))}
          {fair?.clues.map((c, i) => (
            <g key={i}>
              <line x1={x(c.position)} x2={x(c.position)} y1={mid} y2={mid + 30 + (i % 3) * 14} stroke={c.pinned ? INK.gold : INK.text3} strokeWidth={1} />
              <rect x={x(c.position) - 3} y={mid + 30 + (i % 3) * 14} width={6} height={6} fill={c.pinned ? INK.gold : "transparent"} stroke={c.pinned ? INK.gold : INK.text3} />
            </g>
          ))}
          <text x={16} y={14} fill={INK.text3} fontSize={9} fontFamily="var(--font-geist-mono)" letterSpacing="0.14em">
            YOUR PINS
          </text>
          {fair && (
            <text x={16} y={H - 6} fill={INK.text3} fontSize={9} fontFamily="var(--font-geist-mono)" letterSpacing="0.14em">
              WHAT THE BOOK LAID
            </text>
          )}
        </svg>
      )}

      <AnimatePresence>
        {fair && (
          <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4, ease }} className="mb-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
            <p className="mb-1 font-serif text-xl italic text-text">{fair.message}</p>
            <p className="mb-3 text-xs text-text-3">{fair.question}</p>
            <ul className="space-y-2">
              {fair.clues.map((c, i) => (
                <li key={i} className="text-sm">
                  <span className={cx("mr-2 font-mono text-[10px] uppercase tracking-[0.12em]", c.pinned ? "text-[var(--gold)]" : "text-text-3")}>
                    {c.pinned ? "you pinned" : "missed"} · ch {c.chapter}
                  </span>
                  <span className="font-serif italic text-text">“{c.quote}”</span>
                  {c.why && <span className="block text-xs text-text-2">{c.why}</span>}
                </li>
              ))}
            </ul>
          </motion.div>
        )}
      </AnimatePresence>

      {data && !clues.length && !fair && <Empty>Pin anything that feels off: a lie, a letter, a strange silence.</Empty>}
      <div className="mb-4 min-h-[1.5rem] text-sm">
        {active && (
          <p>
            <span className="text-glow-2">{active.text}</span>
            {active.suspect && <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3"> · points at {active.suspect}</span>}
            {active.quote && <span className="block font-serif italic text-text-2">“{active.quote}”</span>}
          </p>
        )}
      </div>
      <ClueList clues={clues} onDelete={async (c) => {
        await fictionApi.deleteClue(bookId, c.id).catch(() => null);
        setData(clues.filter((x) => x.id !== c.id));
      }} />

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        className="mt-4 space-y-2 rounded-xl border border-white/[0.08] p-3"
      >
        <div className="flex items-center gap-2">
          <Pin size={14} className="text-glow" />
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} placeholder="What did you notice?" aria-label="Clue" className="flex-1 bg-transparent py-1 text-sm text-text placeholder:text-text-3 focus:outline-none" />
        </div>
        <input value={quote} onChange={(e) => setQuote(e.target.value)} maxLength={400} placeholder="The exact words (optional)" aria-label="Quoted words" className="w-full bg-transparent py-1 font-serif text-sm italic text-text-2 placeholder:text-text-3 focus:outline-none" />
        <div className="flex items-center gap-2">
          <input value={suspect} onChange={(e) => setSuspect(e.target.value)} maxLength={60} placeholder="Points at… (optional)" aria-label="Suspect" className="flex-1 bg-transparent py-1 text-sm text-text-2 placeholder:text-text-3 focus:outline-none" />
          <button type="submit" disabled={!note.trim()} className="rounded-full bg-glow px-3 py-1 text-xs text-ink transition hover:bg-glow-2 disabled:opacity-40">
            Pin clue
          </button>
        </div>
      </form>
    </Panel>
  );
}

function ClueList({ clues, onDelete }: { clues: Clue[]; onDelete: (c: Clue) => void }) {
  if (!clues.length) return null;
  return (
    <ul className="divide-y divide-white/[0.05]">
      {clues.map((c) => (
        <li key={c.id} className="group flex items-start gap-3 py-2">
          <span className="w-10 shrink-0 font-mono text-[10px] text-text-3">ch {c.chapter}</span>
          <span className="flex-1 text-sm text-text">
            {c.text}
            {c.suspect && <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">→ {c.suspect}</span>}
          </span>
          <button aria-label="Delete clue" onClick={() => onDelete(c)} className="text-text-3 opacity-0 transition group-hover:opacity-100 hover:text-text focus:opacity-100">
            <Trash2 size={13} />
          </button>
        </li>
      ))}
    </ul>
  );
}

// ---------- M2 suspect board + suspicion replay ----------

/**
 * M2 Suspect board: a slider per person you've met; each change is remembered with the page you were on.
 * After a reveal, "Replay" draws how your suspicion moved through the book, with the person the opened
 * envelope points to in gold. Your guesses are yours: vermilion.
 * Mount: Brain page / lens panel (mystery). Registry: `clue_board`.
 */
export function SuspectBoard({ bookId, position }: { bookId: string; position: number }) {
  const { data, setData, state, error, reload } = useLoad(() => fictionApi.suspects(bookId, position), [bookId, position]);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [err, setErr] = useState("");
  const [showAll, setShowAll] = useState(false);

  const suspects = data?.suspects ?? [];
  const shown = showAll ? suspects : [...suspects].sort((a, b) => b.suspicion - a.suspicion).slice(0, 8);

  async function save(name: string, value: number) {
    try {
      await fictionApi.setSuspicion(bookId, name, value, position);
    } catch (e) {
      setErr(errorText(e));
    }
  }

  return (
    <Panel
      kicker="suspects"
      title="Who do you suspect?"
      readout={data && <Stat n={suspects.filter((s) => s.suspicion > 0).length} label="under suspicion" own />}
      actions={
        <button
          onClick={async () => {
            setReplaying(true);
            setErr("");
            try {
              setReplay(await fictionApi.replay(bookId, position));
            } catch (e) {
              setErr(errorText(e));
            } finally {
              setReplaying(false);
            }
          }}
          disabled={replaying}
          className="rounded-full border border-white/15 px-3 py-1 text-xs text-text-2 transition hover:text-text disabled:opacity-50"
        >
          {replaying ? "Replaying…" : "Replay"}
        </button>
      }
    >
      <LoadState state={state} error={error} label="Lining up everyone you've met…" what="Suspect board" onRetry={reload} />
      {err && <ErrorNote>{err}</ErrorNote>}
      {replay && <ReplayChart replay={replay} position={position} />}
      <ul className="space-y-2.5">
        {shown.map((s) => (
          <li key={s.name} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] items-center gap-3">
            <span className="truncate font-serif text-[15px] text-text" title={s.about}>
              {s.name}
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={s.suspicion}
              aria-label={`Suspicion of ${s.name}`}
              onChange={(e) => {
                const v = Number(e.target.value);
                setData({ ...data!, suspects: suspects.map((x) => (x.name === s.name ? { ...x, suspicion: v } : x)) });
              }}
              onPointerUp={(e) => void save(s.name, Number((e.target as HTMLInputElement).value))}
              onKeyUp={(e) => void save(s.name, Number((e.target as HTMLInputElement).value))}
            />
            <span className={cx("text-right font-mono text-[11px] tabular-nums", s.suspicion > 0 ? "text-glow-2" : "text-text-3")}>{Math.round(s.suspicion * 100)}</span>
          </li>
        ))}
      </ul>
      {suspects.length > 8 && (
        <button onClick={() => setShowAll((v) => !v)} className="mt-3 font-mono text-[10px] uppercase tracking-[0.14em] text-text-3 hover:text-text">
          {showAll ? "show fewer" : `show all ${suspects.length}`}
        </button>
      )}
    </Panel>
  );
}

function ReplayChart({ replay, position }: { replay: Replay; position: number }) {
  if (!replay.tracks.length) return <Empty>Move a slider as you read; the replay draws how your hunch changed.</Empty>;
  const W = 720;
  const H = 180;
  const x = (p: number) => 20 + (p / Math.max(position, 1)) * (W - 120);
  const y = (v: number) => H - 20 - v * (H - 40);
  return (
    <div className="mb-5 rounded-xl border border-white/[0.08] bg-white/[0.015] p-3">
      {replay.reveal && (
        <p className="mb-2 text-sm text-text-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--gold)]">the reveal · ch {replay.reveal.chapter} · </span>
          {replay.reveal.outcome}
        </p>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="How your suspicion changed">
        <line x1={20} x2={W - 100} y1={y(0)} y2={y(0)} stroke={INK.line2} />
        {replay.tracks.map((t) => {
          const pts = [...t.history.map((h) => [x(h.position), y(h.value)]), [x(position), y(t.final)]];
          const d = pts.map(([px, py], i) => `${i ? "L" : "M"} ${px} ${py}`).join(" ");
          const colour = t.is_culprit ? INK.gold : INK.own;
          return (
            <g key={t.name} opacity={replay.culprit && !t.is_culprit ? 0.55 : 1}>
              <motion.path d={d} fill="none" stroke={colour} strokeWidth={t.is_culprit ? 2 : 1.2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.4, ease }} />
              {t.history.map((h, i) => (
                <circle key={i} cx={x(h.position)} cy={y(h.value)} r={2.2} fill={colour} />
              ))}
              <text x={x(position) + 6} y={y(t.final) + 3} fill={colour} fontSize={10} fontFamily="var(--font-geist-mono)">
                {t.name.split(" ").slice(-1)[0]}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
