"use client";

import { AnimatePresence, motion } from "motion/react";
import { Lock, Plus, Trash2, Unlock } from "lucide-react";
import { useMemo, useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type CodexEntry, type RuleFlag, type WordMeaning } from "@/lib/api-fiction";
import { Dots, ErrorNote, Segmented, cx, ease } from "@/components/ui";
import { Empty, INK, LoadState, OutsideBadge, Panel, Stat, forceLayout, useLoad } from "./instrument";

// ---------- FS1: glossary + lore codex ----------

type CodexFilter = "all" | "locked" | "unlocked";

/**
 * FS1 Lore codex: every world word, place and group you've met. A term stays LOCKED (name only)
 * until the book itself explains it; then its meaning appears in the book's own terms.
 * For a locked term the reader may choose a dictionary peek, clearly labelled "outside the book".
 * Mount: Brain page / lens panel. Registry: `lore_codex` (fantasy) — also useful for classics.
 */
export function LoreCodex({ bookId, position, language = "en-IN" }: { bookId: string; position: number; language?: string }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.codex(bookId, position), [bookId, position]);
  const [filter, setFilter] = useState<CodexFilter>("all");
  const entries = (data?.entries ?? []).filter((e) => filter === "all" || e.state === filter);
  return (
    <Panel
      kicker="lore codex"
      title="Words of this world"
      readout={data && (
        <>
          <Stat n={data.counts.unlocked} label="explained" />
          <Stat n={data.counts.locked} label="still locked" />
        </>
      )}
      actions={
        <Segmented
          label="Filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "locked", label: "Locked" },
            { value: "unlocked", label: "Explained" },
          ]}
        />
      }
    >
      <LoadState state={state} error={error} label="Reading the world chapter by chapter…" what="Lore codex" onRetry={reload} />
      {data && !entries.length && <Empty>Nothing here yet.</Empty>}
      <div className="grid gap-2 sm:grid-cols-2">
        {entries.map((e, i) => (
          <CodexCard key={e.term} e={e} i={i} bookId={bookId} language={language} />
        ))}
      </div>
    </Panel>
  );
}

const KIND_DOT: Record<string, string> = { place: INK.places, faction: INK.people };

function CodexCard({ e, i, bookId, language }: { e: CodexEntry; i: number; bookId: string; language: string }) {
  const [peek, setPeek] = useState<WordMeaning | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = e.state === "locked";
  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(i * 0.025, 0.5), duration: 0.35, ease }}
      className={cx("rounded-xl border p-3", locked ? "border-dashed border-white/10" : "border-white/[0.08] bg-white/[0.02]")}
    >
      <div className="mb-1 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full" style={{ background: KIND_DOT[e.kind] ?? INK.ideas }} />
        <span className={cx("font-serif text-base", locked ? "text-text-2" : "text-text")}>{e.term}</span>
        <span className="ml-auto font-mono text-[9.5px] uppercase tracking-[0.12em] text-text-3">
          {e.kind} · ch {e.first_chapter}
        </span>
        {locked ? <Lock size={11} className="text-text-3" /> : <Unlock size={11} className="text-text-3" />}
      </div>
      {!locked ? (
        <>
          <p className="text-sm leading-snug text-text-2">{e.meaning}</p>
          {e.members && e.members.length > 0 && <p className="mt-1 font-mono text-[10px] text-text-3">{e.members.join(" · ")}</p>}
        </>
      ) : peek ? (
        <div className="space-y-1">
          <OutsideBadge text="Dictionary · outside the book" />
          <p className="text-sm text-text-2">{peek.meaning}</p>
          {peek.meaning_translated && <p className="text-sm text-text-3">{peek.meaning_translated}</p>}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-text-3">The book hasn&apos;t explained this yet.</p>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                setPeek(await fictionApi.word(bookId, e.term, e.first_pos, language));
              } catch {
                /* a peek is optional; stay locked */
              } finally {
                setBusy(false);
              }
            }}
            className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-text-3 underline-offset-4 hover:text-text hover:underline"
          >
            {busy ? "…" : "peek"}
          </button>
        </div>
      )}
    </motion.div>
  );
}

// ---------- FS2: places / factions map + journey line ----------

/**
 * FS2 Places map: named places as a hand-drawn chart (no real geography is claimed); solid lines are
 * routes someone travelled, dotted lines are places the book connects. Pick a person to draw their
 * journey in order as you've read it. Groups listed below.
 * Mount: Brain page / lens panel. No registry id yet (suggest `world_map`, needs sub fantasy_scifi or adventure).
 */
export function WorldMap({ bookId, position }: { bookId: string; position: number }) {
  const { data, state, error, reload } = useLoad(() => fictionApi.map(bookId, position), [bookId, position]);
  const [who, setWho] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const W = 720;
  const H = 420;
  const pos = useMemo(
    () => (data ? forceLayout(data.places.map((p) => p.name), data.edges, W, H) : {}),
    [data],
  );
  const journey = data?.journeys.find((j) => j.who === who);
  const route = journey
    ? journey.steps.flatMap((s) => [s.from, s.to]).filter((n, i, a) => n && pos[n] && n !== a[i - 1])
    : [];
  const routeD = route.map((n, i) => `${i ? "L" : "M"} ${pos[n].x} ${pos[n].y}`).join(" ");
  const place = data?.places.find((p) => p.name === hover);

  return (
    <Panel
      kicker="places"
      title="Where the story walks"
      readout={data && (
        <>
          <Stat n={data.places.length} label="places" />
          <Stat n={data.edges.filter((e) => e.kind === "route").length} label="routes" />
          <Stat n={data.factions.length} label="groups" />
        </>
      )}
    >
      <LoadState state={state} error={error} label="Charting the places you've been…" what="Places map" onRetry={reload} />
      {data && !data.places.length && <Empty>No named places yet.</Empty>}
      {data && data.places.length > 0 && (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Map of places and routes">
            {/* faint survey grid: a chart, not a real map */}
            {Array.from({ length: 9 }, (_, i) => (
              <line key={`v${i}`} x1={(i + 1) * (W / 10)} x2={(i + 1) * (W / 10)} y1={0} y2={H} stroke={INK.line} strokeWidth={0.5} />
            ))}
            {Array.from({ length: 5 }, (_, i) => (
              <line key={`h${i}`} x1={0} x2={W} y1={(i + 1) * (H / 6)} y2={(i + 1) * (H / 6)} stroke={INK.line} strokeWidth={0.5} />
            ))}
            {data.edges.map((e) => {
              const a = pos[e.a];
              const b = pos[e.b];
              if (!a || !b) return null;
              return (
                <line
                  key={`${e.a}-${e.b}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={INK.places}
                  strokeOpacity={e.kind === "route" ? 0.55 : 0.25}
                  strokeDasharray={e.kind === "route" ? undefined : "2 4"}
                  strokeWidth={e.kind === "route" ? 1.1 : 0.8}
                />
              );
            })}
            <AnimatePresence>
              {routeD && (
                <motion.path
                  key={who}
                  d={routeD}
                  fill="none"
                  stroke={INK.people}
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0, opacity: 0 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 1.6, ease }}
                />
              )}
            </AnimatePresence>
            {data.places.map((p) => {
              const q = pos[p.name];
              if (!q) return null;
              const onRoute = route.includes(p.name);
              return (
                <g key={p.name} onMouseEnter={() => setHover(p.name)} onMouseLeave={() => setHover(null)} tabIndex={0} onFocus={() => setHover(p.name)} aria-label={p.name}>
                  <rect x={q.x - 4} y={q.y - 4} width={8} height={8} transform={`rotate(45 ${q.x} ${q.y})`} fill="#0c0c10" stroke={onRoute ? INK.people : INK.places} strokeWidth={1.2} />
                  <text x={q.x + 9} y={q.y + 3.5} fill={hover === p.name ? INK.text : INK.text2} fontSize={11} fontFamily="var(--font-newsreader), Georgia, serif">
                    {p.name}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="mt-2 min-h-[2.5rem] text-sm text-text-2">
            {place ? (
              <>
                <span className="font-serif text-text">{place.name}</span>
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3"> · {place.kind} · ch {place.first_chapter}</span>
                {place.description && <span> · {place.description}</span>}
              </>
            ) : (
              <span className="text-text-3">Hover a place. Pick someone to trace their journey.</span>
            )}
          </div>
          {data.journeys.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="label mr-1">journey</span>
              {data.journeys.map((j) => (
                <button
                  key={j.who}
                  onClick={() => setWho((w) => (w === j.who ? null : j.who))}
                  aria-pressed={who === j.who}
                  className={cx(
                    "rounded-full border px-2.5 py-0.5 text-xs transition",
                    who === j.who ? "border-white/40 text-text" : "border-white/10 text-text-3 hover:text-text",
                  )}
                >
                  {j.who} <span className="font-mono text-[10px] text-text-3">{j.steps.length}</span>
                </button>
              ))}
            </div>
          )}
          {data.factions.length > 0 && (
            <div className="mt-5">
              <div className="label mb-2">groups</div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {data.factions.map((f) => (
                  <li key={f.name} className="rounded-xl border border-white/[0.06] p-3">
                    <div className="font-serif text-text">{f.name}</div>
                    {f.description && <p className="text-xs text-text-2">{f.description}</p>}
                    {f.members.length > 0 && <p className="mt-1 font-mono text-[10px] text-text-3">{f.members.join(" · ")}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

// ---------- FS3: world rules notebook ----------

/**
 * FS3 World rules notebook: the reader writes the rules of the world in their own words (IKEA effect,
 * real making). "Check this page" asks Prism whether anything here bends one of your rules.
 * Mount: Brain page / lens panel; the check also fits the chapter-end moment. No registry id yet
 * (suggest `world_rules`, sub fantasy_scifi).
 */
export function RulesNotebook({
  bookId,
  position,
  chapter,
  page,
}: {
  bookId: string;
  position: number;
  chapter: number;
  page: number;
}) {
  const { data, setData, state, error, reload } = useLoad(() => fictionApi.rules(bookId, position), [bookId, position]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [flags, setFlags] = useState<RuleFlag[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState("");

  async function add() {
    if (text.trim().length < 2) return;
    setBusy(true);
    try {
      const r = await fictionApi.addRule(bookId, text.trim(), position);
      setData([...(data ?? []), r]);
      setText("");
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setChecking(true);
    setErr("");
    try {
      setFlags((await fictionApi.checkRules(bookId, chapter, page)).flags);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Panel
      kicker="rules notebook"
      title="How this world works"
      readout={data && <Stat n={data.length} label="rules you wrote" own />}
      actions={
        data && data.length > 0 ? (
          <button onClick={check} disabled={checking} className="rounded-full border border-white/15 px-3 py-1 text-xs text-text-2 transition hover:text-text disabled:opacity-50">
            {checking ? "Checking…" : "Check this page"}
          </button>
        ) : null
      }
    >
      <LoadState state={state} error={error} label="Opening your notebook…" what="Rules notebook" onRetry={reload} />
      {checking && <Dots label="Holding this page up against your rules…" />}
      <AnimatePresence>
        {flags && !checking && (
          <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mb-4">
            {flags.length ? (
              flags.map((f) => (
                <div key={f.rule_id} className="mb-2 rounded-xl border border-glow/40 bg-glow/[0.06] px-4 py-3">
                  <div className="font-serif text-base italic text-glow-2">{f.prompt}</div>
                  <div className="text-sm text-text-2">“{f.rule}”</div>
                  <div className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">prism · {Math.round(f.probability * 100)}% sure</div>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-white/[0.06] px-4 py-2 text-sm text-text-3">Nothing on this page bends your rules.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {err && <ErrorNote>{err}</ErrorNote>}
      <ul className="mb-4 space-y-1.5">
        {data?.map((r) => (
          <li key={r.id} className="group flex items-start gap-3 rounded-lg px-1 py-1.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-glow" />
            <span className="flex-1 font-serif text-[15px] text-text">
              {r.text}
              {r.breaks.length > 0 && (
                <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">
                  bent {r.breaks.length}× · ch {r.breaks.map((b) => b.chapter).join(", ")}
                </span>
              )}
            </span>
            <button
              aria-label="Delete rule"
              onClick={async () => {
                await fictionApi.deleteRule(bookId, r.id).catch(() => null);
                setData((data ?? []).filter((x) => x.id !== r.id));
              }}
              className="text-text-3 opacity-0 transition group-hover:opacity-100 hover:text-text focus:opacity-100"
            >
              <Trash2 size={13} />
            </button>
          </li>
        ))}
        {data && !data.length && <Empty>Write a rule the moment you notice one: “Magic always costs a memory.”</Empty>}
      </ul>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
        className="flex items-center gap-2 border-b border-white/15 focus-within:border-glow/60"
      >
        <Plus size={14} className="text-text-3" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          placeholder="A rule of this world, in your words"
          aria-label="New rule"
          className="flex-1 bg-transparent py-2 text-sm text-text placeholder:text-text-3 focus:outline-none"
        />
        <button type="submit" disabled={busy || text.trim().length < 2} className="text-xs text-text-2 hover:text-text disabled:opacity-40">
          Add
        </button>
      </form>
    </Panel>
  );
}
