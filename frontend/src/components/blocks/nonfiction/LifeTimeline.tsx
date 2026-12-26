"use client";

/**
 * B1 Life timeline + people map (PRD 7.4). Feature id: `life_timeline`.
 *
 * "Thread": the life as one vertical thread, a knot per event the reader has passed, years and
 * ages from the text only (background and the author's look-back are dimmed and labelled).
 * A life ribbon on top spans birth → the year the reader has reached; vermilion = you are here.
 * "People": a radial map, the person at the centre, everyone met so far grouped by relation.
 * Everything is from the book and stops at the reader's page.
 */

import { useMemo, useState } from "react";
import { nfApi, type LifeEvent, type LifePerson, type Timeline } from "@/lib/api-nonfiction";
import { cx } from "@/components/ui";
import { BookBadge, CountUp, Empty, GROUP_COLOR, Glass, LoadState, Micro, NF, Quote, useJump, useLoad } from "./kit";

export type NonfictionBlockProps = {
  bookId: string;
  position: number;
  chapter: number;
  page?: number;
  language: string;
  onJump?: (chapter: number, page: number) => void;
};

type Tab = "thread" | "people";

export default function LifeTimeline({ bookId, position, onJump }: NonfictionBlockProps) {
  const [tab, setTab] = useState<Tab>("thread");
  const { data, state, error, reload } = useLoad(() => nfApi.timeline(bookId, position), [bookId, position]);
  const jump = useJump(bookId, onJump);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-full border border-white/[0.08] p-0.5">
          {(["thread", "people"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              aria-pressed={tab === t}
              className={cx(
                "rounded-full px-3 py-1 font-mono text-[10px] uppercase tracking-[0.14em] transition",
                tab === t ? "bg-white/[0.07] text-text" : "text-text-3 hover:text-text-2",
              )}
            >
              {t === "thread" ? "Life thread" : "People"}
            </button>
          ))}
        </div>
        <BookBadge />
      </div>
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="The life timeline"
        lines={["Reading the chapters you've finished…", "Finding dates the book states…", "Checking every quote against the text…"]}
      />
      {data && (tab === "thread" ? <Thread t={data} onJump={jump} /> : <PeopleMap t={data} onJump={jump} />)}
    </div>
  );
}

// ---------- Life thread ----------

function Thread({ t, onJump }: { t: Timeline; onJump: (p: number) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const life = t.events.filter((e) => e.kind === "life");
  const dated = life.filter((e) => e.year);
  const nowYear = dated.length ? dated[dated.length - 1].year! : null;
  const nowAge = t.birth_year && nowYear ? nowYear - t.birth_year : null;

  if (!t.events.length) return <Empty>Nothing dated yet. Keep reading.</Empty>;

  // Group by chapter so the thread reads in the book's own order.
  const byChapter = new Map<number, LifeEvent[]>();
  t.events.forEach((e) => byChapter.set(e.chapter, [...(byChapter.get(e.chapter) ?? []), e]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Glass className="p-3">
          <Micro>Events passed</Micro>
          <CountUp value={life.length} className="text-xl text-text" />
        </Glass>
        <Glass className="p-3">
          <Micro>Year reached</Micro>
          <span className="font-mono text-xl tabular-nums text-text">{nowYear ?? "—"}</span>
        </Glass>
        <Glass className="p-3" own>
          <Micro color={NF.own}>Their age</Micro>
          {nowAge !== null ? <CountUp value={nowAge} className="text-xl" color={NF.own} /> : <span className="font-mono text-xl text-text-3">—</span>}
        </Glass>
      </div>

      {t.birth_year && nowYear && <Ribbon birth={t.birth_year} now={nowYear} events={dated} periods={t.periods} />}

      <ol className="relative">
        {/* the thread */}
        <span aria-hidden className="absolute bottom-3 left-[52px] top-1 w-px bg-white/[0.12]" />
        {[...byChapter.entries()].map(([ch, evs]) => {
          const period = t.periods.find((p) => p.chapter === ch);
          return (
            <li key={ch} className="mb-2">
              <div className="mb-1.5 ml-[64px] font-mono text-[9.5px] uppercase tracking-[0.14em] text-text-3">
                {period?.title.replace(/^Chapter\s+[IVXLC\d]+\.\s*/i, "") ?? `Chapter ${ch}`}
                {period?.years && (
                  <span className="ml-2 text-text-3/80">
                    {period.years[0] === period.years[1] ? period.years[0] : `${period.years[0]}–${period.years[1]}`}
                    {period.approx && " ≈"}
                  </span>
                )}
              </div>
              <ul>
                {evs.map((e, i) => {
                  const key = e.position * 100 + i;
                  const dim = e.kind !== "life";
                  return (
                    <li key={key} className="relative flex gap-3 py-1.5">
                      <span className={cx("w-[40px] shrink-0 pt-0.5 text-right font-mono text-[10.5px] tabular-nums", dim ? "text-text-3/70" : "text-[#d9b56f]")}>
                        {e.year ?? ""}
                      </span>
                      <span
                        aria-hidden
                        className="relative z-10 mt-[7px] h-[7px] w-[7px] shrink-0 rounded-full border"
                        style={{
                          borderColor: dim ? NF.line2 : NF.time,
                          background: dim ? "transparent" : NF.time,
                          marginLeft: 1,
                        }}
                      />
                      <div className="min-w-0 flex-1">
                        <button
                          onClick={() => setOpen(open === key ? null : key)}
                          className={cx("text-left text-[13px] leading-snug transition hover:text-text", dim ? "text-text-3" : "text-text-2")}
                          aria-expanded={open === key}
                        >
                          {e.summary}
                          {e.age !== null && <span className="ml-1.5 font-mono text-[10px] text-text-3">age {e.age}</span>}
                          {dim && (
                            <span className="ml-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-text-3">
                              {e.kind === "frame" ? "looking back" : "background"}
                            </span>
                          )}
                        </button>
                        {open === key && <Quote evidence={e.evidence} onJump={onJump} className="mt-2" />}
                        {open === key && !e.evidence && <p className="mt-1 text-xs text-text-3">No exact line found for this one.</p>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
        <li className="relative flex gap-3 pt-1">
          <span className="w-[40px] shrink-0 text-right font-mono text-[9.5px] uppercase tracking-[0.12em] text-[#e4572e]">you</span>
          <span aria-hidden className="relative z-10 mt-[3px] h-[9px] w-[9px] shrink-0 rounded-full bg-[#e4572e] shadow-[0_0_12px_rgba(228,87,46,0.6)]" />
          <span className="text-[12px] text-text-3">You are here. The thread goes on as you read.</span>
        </li>
      </ol>
    </div>
  );
}

/** Birth → year reached, with period bands and a tick per dated event. */
function Ribbon({ birth, now, events, periods }: { birth: number; now: number; events: LifeEvent[]; periods: Timeline["periods"] }) {
  const W = 340;
  const pad = 14;
  const span = Math.max(now - birth, 1);
  const x = (y: number) => pad + ((Math.min(Math.max(y, birth), now) - birth) / span) * (W - pad * 2);
  const decades = useMemo(() => {
    const out: number[] = [];
    for (let d = Math.ceil(birth / 10) * 10; d <= now; d += 10) out.push(d);
    return out;
  }, [birth, now]);
  return (
    <Glass className="px-2 py-3">
      <Micro className="mb-1 px-2">Life ribbon · from the book&apos;s dates</Micro>
      <svg viewBox={`0 0 ${W} 54`} className="w-full" role="img" aria-label={`Life from ${birth} to ${now}`}>
        {periods
          .filter((p) => p.years && !p.approx)
          .map((p, i) => (
            <rect key={p.chapter} x={x(p.years![0])} y={14} width={Math.max(x(p.years![1]) - x(p.years![0]), 1.5)} height={14}
              fill={i % 2 ? "rgba(217,181,111,0.10)" : "rgba(217,181,111,0.18)"} />
          ))}
        <line x1={pad} x2={W - pad} y1={21} y2={21} stroke={NF.line2} strokeWidth={1} />
        {events.map((e, i) => (
          <line key={i} x1={x(e.year!)} x2={x(e.year!)} y1={15} y2={27} stroke={NF.time} strokeWidth={1} />
        ))}
        {decades.map((d) => (
          <g key={d}>
            <line x1={x(d)} x2={x(d)} y1={30} y2={34} stroke={NF.line2} />
            <text x={x(d)} y={45} textAnchor="middle" fontSize={8.5} fontFamily="var(--font-mono-face), monospace" fill={NF.text3}>
              {d}
            </text>
          </g>
        ))}
        <text x={pad} y={9} fontSize={8.5} fontFamily="var(--font-mono-face), monospace" fill={NF.text3}>
          b. {birth}
        </text>
        <circle cx={x(now)} cy={21} r={4} fill={NF.own} />
        <text x={x(now)} y={9} textAnchor="end" fontSize={8.5} fontFamily="var(--font-mono-face), monospace" fill={NF.own}>
          {now}
        </text>
      </svg>
    </Glass>
  );
}

// ---------- People map ----------

function PeopleMap({ t, onJump }: { t: Timeline; onJump: (p: number) => void }) {
  const [sel, setSel] = useState<string | null>(null);
  const S = 340;
  const c = S / 2;
  const groups = t.groups.filter((g) => t.people.some((p) => p.group === g));
  const placed = useMemo(() => {
    const out: (LifePerson & { x: number; y: number; r: number })[] = [];
    const sector = (Math.PI * 2) / Math.max(groups.length, 1);
    groups.forEach((g, gi) => {
      const members = t.people.filter((p) => p.group === g).sort((a, b) => b.mentions - a.mentions || a.position - b.position);
      members.forEach((p, i) => {
        const ring = 52 + (i % 4) * 26 + Math.floor(i / 4) * 6; // closest ring = most present
        const a0 = gi * sector - Math.PI / 2;
        const ang = a0 + sector * ((i % 4 === 0 ? 0.5 : ((i * 0.618) % 1) * 0.8 + 0.1));
        out.push({ ...p, x: c + Math.cos(ang) * Math.min(ring, c - 18), y: c + Math.sin(ang) * Math.min(ring, c - 18), r: Math.min(2.5 + p.mentions, 6) });
      });
    });
    return out;
  }, [t.people, groups, c]);
  const chosen = placed.find((p) => p.name === sel) ?? null;

  if (!t.people.length) return <Empty>No one met yet.</Empty>;
  const sector = 360 / Math.max(groups.length, 1);

  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${S} ${S}`} className="w-full" role="img" aria-label={`People around ${t.subject}`}>
        {[52, 78, 104, 130, 156].map((r) => (
          <circle key={r} cx={c} cy={c} r={r} fill="none" stroke={NF.line} strokeDasharray={r === 156 ? "2 4" : undefined} />
        ))}
        {groups.map((g, gi) => {
          const a = ((gi * sector - 90) * Math.PI) / 180;
          const mid = (((gi + 0.5) * sector - 90) * Math.PI) / 180;
          return (
            <g key={g}>
              <line x1={c} y1={c} x2={c + Math.cos(a) * 160} y2={c + Math.sin(a) * 160} stroke={NF.line} />
              <text x={c + Math.cos(mid) * 166} y={c + Math.sin(mid) * 166 + 3} textAnchor="middle" fontSize={8}
                fontFamily="var(--font-mono-face), monospace" fill={GROUP_COLOR[g]} letterSpacing="0.12em">
                {g.toUpperCase()}
              </text>
            </g>
          );
        })}
        {placed.map((p) => (
          <line key={`l-${p.name}`} x1={c} y1={c} x2={p.x} y2={p.y} stroke={GROUP_COLOR[p.group]} strokeOpacity={sel === p.name ? 0.7 : 0.12} />
        ))}
        {placed.map((p) => (
          <g key={p.name} onClick={() => setSel(sel === p.name ? null : p.name)} className="cursor-pointer">
            <circle cx={p.x} cy={p.y} r={p.r + 6} fill="transparent" />
            <circle cx={p.x} cy={p.y} r={p.r} fill={GROUP_COLOR[p.group]} fillOpacity={sel && sel !== p.name ? 0.35 : 0.9} />
            {(p.mentions > 1 || sel === p.name) && (
              <text x={p.x} y={p.y - p.r - 4} textAnchor="middle" fontSize={8.5} fontFamily="var(--font-mono-face), monospace" fill={sel === p.name ? NF.text : NF.text2}>
                {p.name.length > 18 ? `${p.name.slice(0, 17)}…` : p.name}
              </text>
            )}
          </g>
        ))}
        <circle cx={c} cy={c} r={20} fill="#0b0b0f" stroke={NF.line2} />
        <text x={c} y={c + 3} textAnchor="middle" fontSize={9} fontFamily="var(--font-newsreader), serif" fontStyle="italic" fill={NF.text}>
          {t.subject.split(" ").slice(-1)[0]}
        </text>
      </svg>
      {chosen ? (
        <Glass>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-serif text-lg text-text">{chosen.name}</span>
            <span className="font-mono text-[9.5px] uppercase tracking-[0.14em]" style={{ color: GROUP_COLOR[chosen.group] }}>
              {chosen.group}
            </span>
          </div>
          <p className="mt-1 text-sm text-text-2">{chosen.relation}</p>
          <p className="mt-1 font-mono text-[10px] text-text-3">
            first met ch {chosen.first_chapter} · {chosen.mentions} {chosen.mentions === 1 ? "chapter" : "chapters"}
          </p>
          <Quote evidence={chosen.evidence} onJump={onJump} className="mt-3" />
        </Glass>
      ) : (
        <p className="text-center font-mono text-[10px] text-text-3">
          {t.people.length} people so far · tap a dot · closer = more present
        </p>
      )}
    </div>
  );
}
