"use client";

import { AnimatePresence, motion } from "motion/react";
import { Cloud, CloudLightning, Sun } from "lucide-react";
import { useMemo, useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type Forecast, type RelLink, type RelSnapshot, type Weather } from "@/lib/api-fiction";
import { Segmented, cx, ease } from "@/components/ui";
import { Empty, INK, KIND_COLOR, LoadState, Panel, Stat, useLoad } from "./instrument";

type View = "mala" | "loom";

const WEATHER_ICON: Record<Weather, typeof Sun> = { sun: Sun, cloud: Cloud, storm: CloudLightning };
const WEATHER_WORD: Record<Weather, string> = { sun: "warm", cloud: "uneasy", storm: "stormy" };

/** The snapshot of a link as of time t (or null if the bond hadn't appeared yet). */
function at(link: RelLink, t: number): RelSnapshot | null {
  let snap: RelSnapshot | null = null;
  for (const h of link.history) if (h.pos <= t) snap = h;
  return snap;
}

/**
 * F10 time-scrub relationship web + RD1 relationship map + RD2 relationship weather.
 * Two views of the same bonds, both spoiler-safe (nothing past the reader's page is ever loaded):
 *  - Mala: everyone met, as beads on a thread in the order you met them; bonds are cords across it.
 *  - Loom: each person is a warp thread running down the book; each bond is a weft crossing at the
 *    page where it showed up, textured by its weather (solid = warm, dotted = uneasy, zigzag = storm).
 * Drag the time slider to watch bonds form and change. Pick a bond to see its history and seal a
 * weather forecast (an envelope that opens a couple of chapters later).
 * Mount: Brain page / lens panel. Registry feature: `relationship_map` (RD1/F10).
 */
export function RelationshipWeb({
  bookId,
  position,
  weatherDefault = false,
}: {
  bookId: string;
  position: number;
  weatherDefault?: boolean;
}) {
  const { data, state, error, reload } = useLoad(() => fictionApi.relations(bookId, position), [bookId, position]);
  const [scrub, setScrub] = useState<number | null>(null); // null = follow your page
  const t = scrub === null ? position : Math.min(scrub, position);
  const setT = (v: number) => setScrub(v >= position ? null : v);
  const [view, setView] = useState<View>("mala");
  const [weather, setWeather] = useState(weatherDefault);
  const [focus, setFocus] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const minT = data?.nodes.length ? Math.min(...data.nodes.map((n) => n.first_pos)) : 0;
  const nodes = useMemo(() => (data?.nodes ?? []).filter((n) => n.first_pos <= t), [data, t]);
  const links = useMemo(
    () => (data?.links ?? []).map((l) => ({ l, s: at(l, t) })).filter((x): x is { l: RelLink; s: RelSnapshot } => x.s !== null),
    [data, t],
  );
  const pickedLink = data?.links.find((l) => l.id === picked) ?? null;

  return (
    <Panel
      kicker="relationships"
      title="Who is bound to whom"
      readout={data && (
        <>
          <Stat n={nodes.length} label="people" />
          <Stat n={links.length} label="bonds" />
          <Stat n={links.filter((x) => x.s.weather === "storm").length} label="stormy" />
        </>
      )}
      actions={
        <Segmented
          label="View"
          value={view}
          onChange={setView}
          options={[
            { value: "mala", label: "Mala", hint: "People as beads, bonds as cords" },
            { value: "loom", label: "Loom", hint: "Bonds woven across the book" },
          ]}
        />
      }
    >
      <LoadState state={state} error={error} label="Tracing the bonds chapter by chapter…" what="Relationship web" onRetry={reload} />
      {data && !data.links.length && <Empty>No bonds yet. They appear as people meet.</Empty>}
      {data && data.links.length > 0 && (
        <>
          {view === "mala" ? (
            <Mala nodes={nodes.map((n) => n.name)} links={links} weather={weather} focus={focus} picked={picked} onFocus={setFocus} onPick={setPicked} />
          ) : (
            <Loom
              people={data.nodes}
              links={data.links}
              t={t}
              minT={minT}
              position={position}
              weather={weather}
              picked={picked}
              onPick={setPicked}
            />
          )}

          <TimeScrub
            t={t}
            min={minT}
            max={position}
            chapters={data.chapters.filter((c) => c.start >= minT)}
            onChange={setT}
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">
              {Object.entries(KIND_COLOR)
                .filter(([k]) => links.some((x) => x.s.kind === k))
                .map(([k, c]) => (
                  <span key={k} className="inline-flex items-center gap-1.5">
                    <span className="h-px w-3" style={{ background: c }} /> {k}
                  </span>
                ))}
            </div>
            <button
              onClick={() => setWeather((w) => !w)}
              aria-pressed={weather}
              className={cx(
                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition",
                weather ? "border-white/30 text-text" : "border-white/10 text-text-3 hover:text-text",
              )}
            >
              <Cloud size={12} /> Relationship weather
            </button>
          </div>

          <AnimatePresence>
            {pickedLink && (
              <BondCard key={pickedLink.id} bookId={bookId} position={position} link={pickedLink} t={t} onClose={() => setPicked(null)} />
            )}
          </AnimatePresence>
          <Forecasts bookId={bookId} position={position} />
        </>
      )}
    </Panel>
  );
}

// ---------- Mala view ----------

function Mala({
  nodes,
  links,
  weather,
  focus,
  picked,
  onFocus,
  onPick,
}: {
  nodes: string[];
  links: { l: RelLink; s: RelSnapshot }[];
  weather: boolean;
  focus: string | null;
  picked: string | null;
  onFocus: (n: string | null) => void;
  onPick: (id: string) => void;
}) {
  const S = 520;
  const C = S / 2;
  const R = S * 0.36;
  const pos = useMemo(() => {
    const out: Record<string, { x: number; y: number; a: number }> = {};
    nodes.forEach((n, i) => {
      const a = -Math.PI / 2 + (i / Math.max(nodes.length, 1)) * Math.PI * 2;
      out[n] = { x: C + Math.cos(a) * R, y: C + Math.sin(a) * R, a };
    });
    return out;
  }, [nodes, C, R]);
  const degree = (n: string) => links.filter((x) => x.l.a === n || x.l.b === n).length;

  return (
    <svg viewBox={`0 0 ${S} ${S}`} className="mx-auto block w-full max-w-[520px]" role="img" aria-label="People as beads on a thread; bonds as cords">
      {/* the thread the beads sit on */}
      <circle cx={C} cy={C} r={R} fill="none" stroke={INK.line2} strokeWidth={0.8} />
      {links.map(({ l, s }) => {
        const a = pos[l.a];
        const b = pos[l.b];
        if (!a || !b) return null;
        const lit = (!focus || l.a === focus || l.b === focus) && (!picked || picked === l.id);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        // pull the cord towards the centre: closer pairs bend less
        const cx1 = C + (mx - C) * 0.25;
        const cy1 = C + (my - C) * 0.25;
        const Icon = WEATHER_ICON[s.weather];
        return (
          <g key={l.id} onClick={() => onPick(l.id)} style={{ cursor: "pointer" }}>
            <path d={`M ${a.x} ${a.y} Q ${cx1} ${cy1} ${b.x} ${b.y}`} fill="none" stroke="transparent" strokeWidth={10} />
            <motion.path
              d={`M ${a.x} ${a.y} Q ${cx1} ${cy1} ${b.x} ${b.y}`}
              fill="none"
              stroke={KIND_COLOR[s.kind]}
              strokeWidth={picked === l.id ? 2 : 1.1}
              strokeDasharray={weather ? (s.weather === "cloud" ? "2 3" : s.weather === "storm" ? "6 2 1 2" : undefined) : undefined}
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: lit ? 0.85 : 0.08 }}
              transition={{ duration: 0.7, ease }}
            />
            {weather && lit && (
              <foreignObject x={(a.x + b.x) / 2 * 0.5 + cx1 * 0.5 - 7} y={(a.y + b.y) / 2 * 0.5 + cy1 * 0.5 - 7} width={14} height={14}>
                <Icon size={13} color={s.weather === "storm" ? "#d9a35b" : INK.text2} />
              </foreignObject>
            )}
          </g>
        );
      })}
      {nodes.map((n) => {
        const p = pos[n];
        const r = 3.5 + Math.min(degree(n), 6) * 0.9;
        const outside = p.x >= C;
        const lit = !focus || focus === n || links.some((x) => (x.l.a === focus && x.l.b === n) || (x.l.b === focus && x.l.a === n));
        return (
          <g
            key={n}
            onMouseEnter={() => onFocus(n)}
            onMouseLeave={() => onFocus(null)}
            onFocus={() => onFocus(n)}
            onBlur={() => onFocus(null)}
            tabIndex={0}
            aria-label={n}
            style={{ cursor: "default" }}
            opacity={lit ? 1 : 0.3}
          >
            <motion.circle cx={p.x} cy={p.y} r={r} fill="#0b0c10" stroke={INK.people} strokeWidth={1.2} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ duration: 0.4, ease }} />
            <circle cx={p.x} cy={p.y} r={1.4} fill={INK.people} />
            <text
              x={p.x + Math.cos(p.a) * (r + 8)}
              y={p.y + Math.sin(p.a) * (r + 8) + 3}
              textAnchor={Math.abs(p.x - C) < 8 ? "middle" : outside ? "start" : "end"}
              fill={focus === n ? INK.text : INK.text2}
              fontSize={10.5}
              fontFamily="var(--font-newsreader), Georgia, serif"
            >
              {n}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------- Loom view ----------

function Loom({
  people,
  links,
  t,
  minT,
  position,
  weather,
  picked,
  onPick,
}: {
  people: { name: string; first_pos: number }[];
  links: RelLink[];
  t: number;
  minT: number;
  position: number;
  weather: boolean;
  picked: string | null;
  onPick: (id: string) => void;
}) {
  const W = 720;
  const H = 420;
  const top = 46;
  const bottom = H - 16;
  const cols = people.length;
  const xOf = (name: string) => {
    const i = people.findIndex((p) => p.name === name);
    return 30 + (i + 0.5) * ((W - 60) / Math.max(cols, 1));
  };
  const y = (pos: number) => top + ((pos - minT) / Math.max(position - minT, 1)) * (bottom - top);

  return (
    <div className="scrollbar-thin overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[600px]" role="img" aria-label="Bonds woven across the book over time">
        {people.map((p, i) => {
          const x = xOf(p.name);
          const visible = p.first_pos <= t;
          return (
            <g key={p.name} opacity={visible ? 1 : 0.12}>
              <line x1={x} x2={x} y1={y(p.first_pos)} y2={y(Math.max(t, p.first_pos))} stroke={INK.people} strokeOpacity={0.45} strokeWidth={0.8} />
              <circle cx={x} cy={y(p.first_pos)} r={2} fill={INK.people} />
              <text
                x={x}
                y={top - 10 - (i % 2) * 12}
                textAnchor="middle"
                fill={INK.text2}
                fontSize={9}
                fontFamily="var(--font-geist-mono)"
              >
                {p.name.replace(/^(Mr|Mrs|Miss|Sir|Lady)\.? /, "").slice(0, 12)}
              </text>
            </g>
          );
        })}
        {links.flatMap((l) =>
          l.history
            .filter((h) => h.pos <= t)
            .map((h, k) => {
              const xa = xOf(l.a);
              const xb = xOf(l.b);
              const yy = y(h.pos);
              const lit = !picked || picked === l.id;
              const path =
                weather && h.weather === "storm"
                  ? zigzag(Math.min(xa, xb), Math.max(xa, xb), yy)
                  : `M ${Math.min(xa, xb)} ${yy} L ${Math.max(xa, xb)} ${yy}`;
              return (
                <g key={`${l.id}-${k}`} onClick={() => onPick(l.id)} style={{ cursor: "pointer" }} opacity={lit ? 1 : 0.15}>
                  <path d={`M ${Math.min(xa, xb)} ${yy} L ${Math.max(xa, xb)} ${yy}`} stroke="transparent" strokeWidth={8} />
                  <path
                    d={path}
                    fill="none"
                    stroke={KIND_COLOR[h.kind]}
                    strokeWidth={picked === l.id ? 1.8 : 1}
                    strokeOpacity={0.85}
                    strokeDasharray={weather && h.weather === "cloud" ? "2 3" : undefined}
                  />
                  <circle cx={xa} cy={yy} r={1.6} fill={KIND_COLOR[h.kind]} />
                  <circle cx={xb} cy={yy} r={1.6} fill={KIND_COLOR[h.kind]} />
                </g>
              );
            }),
        )}
        {/* the slider's moment, and your page */}
        <line x1={14} x2={W - 14} y1={y(t)} y2={y(t)} stroke={INK.own} strokeOpacity={t === position ? 0.6 : 0.3} strokeDasharray="2 4" />
        <text x={W - 14} y={y(t) - 4} textAnchor="end" fill={INK.own} fontSize={9} fontFamily="var(--font-geist-mono)" letterSpacing="0.14em">
          {t === position ? "YOUR PAGE" : "THEN"}
        </text>
      </svg>
    </div>
  );
}

function zigzag(x0: number, x1: number, y: number): string {
  const step = 6;
  let d = `M ${x0} ${y}`;
  let up = true;
  for (let x = x0 + step; x < x1; x += step) {
    d += ` L ${x} ${y + (up ? -2.5 : 2.5)}`;
    up = !up;
  }
  return `${d} L ${x1} ${y}`;
}

// ---------- Time scrub ----------

function TimeScrub({
  t,
  min,
  max,
  chapters,
  onChange,
}: {
  t: number;
  min: number;
  max: number;
  chapters: { index: number; title: string; start: number }[];
  onChange: (t: number) => void;
}) {
  const pct = (p: number) => ((p - min) / Math.max(max - min, 1)) * 100;
  const chapterNow = [...chapters].reverse().find((c) => c.start <= t);
  return (
    <div className="mt-4">
      <div className="mb-1 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.14em] text-text-3">
        <span>first meeting</span>
        <span className={t === max ? "text-glow-2" : "text-text-2"}>{t === max ? "your page" : `as of ch ${chapterNow?.index ?? "–"}`}</span>
      </div>
      <div className="relative">
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-white/10" />
        {chapters.map((c) => (
          <span key={c.index} className="pointer-events-none absolute top-1/2 h-2 w-px -translate-y-1/2 bg-white/20" style={{ left: `${pct(c.start)}%` }} />
        ))}
        <input
          type="range"
          min={min}
          max={max}
          value={t}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label="Scrub through time"
          className="relative w-full"
        />
      </div>
    </div>
  );
}

// ---------- Bond card + forecast (RD2) ----------

function BondCard({
  bookId,
  position,
  link,
  t,
  onClose,
}: {
  bookId: string;
  position: number;
  link: RelLink;
  t: number;
  onClose: () => void;
}) {
  const [forecast, setForecast] = useState<Weather | null>(null);
  const [confidence, setConfidence] = useState(0.6);
  const [state, setState] = useState<"idle" | "sealing" | "sealed" | "error">("idle");
  const [msg, setMsg] = useState("");
  const history = link.history.filter((h) => h.pos <= t);

  async function seal() {
    if (!forecast) return;
    setState("sealing");
    try {
      const f = await fictionApi.forecast(bookId, link.a, link.b, forecast, confidence, position, 2);
      setState("sealed");
      setMsg(`Sealed. It opens after chapter ${f.opens_after_chapter}.`);
    } catch (e) {
      setState("error");
      setMsg(errorText(e));
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: 0.35, ease }}
      className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="font-serif text-lg text-text">
          {link.a} <span className="text-text-3">&</span> {link.b}
        </div>
        <button onClick={onClose} className="font-mono text-[10px] uppercase tracking-[0.14em] text-text-3 hover:text-text">
          close
        </button>
      </div>
      <ol className="relative mb-4 space-y-2 border-l border-white/10 pl-4">
        {history.map((h, i) => {
          const Icon = WEATHER_ICON[h.weather];
          return (
            <li key={i} className="relative">
              <span className="absolute -left-[19px] top-1.5 h-1.5 w-1.5 rounded-full" style={{ background: KIND_COLOR[h.kind] }} />
              <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">
                ch {h.chapter} · {h.kind} · <Icon size={11} /> {WEATHER_WORD[h.weather]}
              </div>
              <div className="text-sm text-text-2">{h.label}</div>
            </li>
          );
        })}
      </ol>
      {t === position && state !== "sealed" && (
        <div className="border-t border-white/[0.06] pt-3">
          <div className="label mb-2">forecast: how will things stand in two chapters?</div>
          <div className="mb-3 flex gap-2">
            {(["sun", "cloud", "storm"] as Weather[]).map((w) => {
              const Icon = WEATHER_ICON[w];
              return (
                <button
                  key={w}
                  onClick={() => setForecast(w)}
                  aria-pressed={forecast === w}
                  className={cx(
                    "inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border py-1.5 text-xs transition",
                    forecast === w ? "border-glow/60 bg-glow/10 text-glow-2" : "border-white/10 text-text-2 hover:border-white/25",
                  )}
                >
                  <Icon size={13} /> {WEATHER_WORD[w]}
                </button>
              );
            })}
          </div>
          {forecast && (
            <div className="flex items-center gap-3">
              <label className="flex flex-1 items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">
                sure
                <input type="range" min={0.1} max={1} step={0.05} value={confidence} onChange={(e) => setConfidence(Number(e.target.value))} className="flex-1" />
                <span className="w-8 tabular-nums text-text-2">{Math.round(confidence * 100)}%</span>
              </label>
              <button
                onClick={seal}
                disabled={state === "sealing"}
                className="rounded-full bg-glow px-3 py-1.5 text-xs text-ink transition hover:bg-glow-2 disabled:opacity-50"
              >
                {state === "sealing" ? "Sealing…" : "Seal it"}
              </button>
            </div>
          )}
        </div>
      )}
      {msg && <p className={cx("mt-2 text-xs", state === "error" ? "text-[#f1c9c2]" : "text-glow-2")}>{msg}</p>}
    </motion.div>
  );
}

function Forecasts({ bookId, position }: { bookId: string; position: number }) {
  const { data } = useLoad<Forecast[]>(() => fictionApi.forecasts(bookId, position), [bookId, position]);
  if (!data?.length) return null;
  return (
    <div className="mt-5">
      <div className="label mb-2">your forecasts</div>
      <ul className="space-y-1.5">
        {data.map((f) => {
          const Icon = WEATHER_ICON[f.forecast];
          return (
            <li key={f.id} className="flex items-center gap-3 text-sm">
              <span
                className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-full border", f.status === "sealed" ? "border-glow" : "border-white/20")}
                aria-label={f.status}
              >
                <span className={cx("h-1.5 w-1.5 rounded-full", f.status === "sealed" ? "bg-glow" : f.correct ? "bg-[var(--gold)]" : "bg-white/30")} />
              </span>
              <span className="min-w-0 flex-1 truncate text-text-2">
                {f.a} & {f.b}: <Icon size={12} className="inline" /> {WEATHER_WORD[f.forecast]}
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-text-3">
                {f.status === "sealed"
                  ? `opens after ch ${f.opens_after_chapter}`
                  : f.correct
                    ? "you called it"
                    : f.actual
                      ? `it was ${WEATHER_WORD[f.actual]}`
                      : "no reading"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
