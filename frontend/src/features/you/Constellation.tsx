import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Sparkles } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { errorText } from "@/lib/api";
import { youApi, type Constellation as Sky, type StarNode } from "@/lib/api-you";
import { lastSpot } from "@/lib/local";
import { t, useT } from "@/i18n";
import { Count } from "@/ui/fx";
import { Button, Empty, ErrorLine, Ink, Kicker, cx, spring } from "../kit";

type Kind = Exclude<StarNode["type"], "book">;
const KINDS: { id: Kind; label: string }[] = [
  { id: "person", label: "people" },
  { id: "place", label: "places" },
  { id: "question", label: "questions" },
  { id: "idea", label: "ideas" },
];
type Placed = StarNode & { x: number; y: number; a: number };
type Home = { x: number; y: number; book: StarNode };
const R = 92;
const CELL = 300;
const TAU = Math.PI * 2;

const polar = (cx0: number, cy0: number, a: number, r: number) => ({ x: cx0 + Math.sin(a) * r, y: cy0 - Math.cos(a) * r });
const arc = (x: number, y: number, r: number, f: number) => {
  if (f >= 0.999) return `M${x} ${y - r} A${r} ${r} 0 1 1 ${x - 0.01} ${y - r}`;
  const e = polar(x, y, f * TAU, r);
  return `M${x} ${y - r} A${r} ${r} 0 ${f > 0.5 ? 1 : 0} 1 ${e.x} ${e.y}`;
};
/** deterministic scatter, so the sky holds still between renders */
const rand = (i: number) => {
  const v = Math.sin(i * 127.1) * 43758.5453;
  return v - Math.floor(v);
};

function Shape({ kind, x, y, r }: { kind: Kind; x: number; y: number; r: number }) {
  if (kind === "person") return <circle cx={x} cy={y} r={r} fill="#f2ebe3" />;
  if (kind === "place") return <circle cx={x} cy={y} r={r} fill="none" stroke="#bfb2aa" strokeWidth={1.3} />;
  if (kind === "idea") return <rect x={x - r} y={y - r} width={r * 2} height={r * 2} fill="#d8cdc4" transform={`rotate(45 ${x} ${y})`} />;
  return <circle cx={x} cy={y} r={r + 0.5} fill="none" stroke="#bfb2aa" strokeWidth={1.2} strokeDasharray="2.2 2" />;
}

/**
 * G6: each book is a small system. Its ring is the book's length, clockwise from the top; only the part you
 * have read is drawn solid, and every star sits where you met it. Ideas shared between books cross the sky.
 */
export default function Constellation() {
  useT();
  const [sky, setSky] = useState<Sky | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState<Kind[]>([]);
  const [focus, setFocus] = useState<string | null>(null);
  const [width, setWidth] = useState(380);
  const [current] = useState(() => lastSpot()?.bookId);
  const wrap = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const load = (ai: boolean) => {
    setError("");
    setBusy(ai);
    youApi.constellation(ai).then(setSky).catch((e) => setError(errorText(e, "Couldn't draw your sky."))).finally(() => setBusy(false));
  };
  useEffect(() => {
    load(false);
  }, []);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // the far stars drift against the pointer, for depth
  const px = useSpring(useMotionValue(0), { stiffness: 40, damping: 20 });
  const py = useSpring(useMotionValue(0), { stiffness: 40, damping: 20 });
  const nx = useTransform(px, (v) => v * -0.5);
  const ny = useTransform(py, (v) => v * -0.5);

  const layout = useMemo(() => {
    const books = sky?.nodes.filter((n) => n.type === "book") ?? [];
    const cols = Math.max(1, Math.min(books.length, Math.floor(width / 280)));
    const rows = Math.max(1, Math.ceil(books.length / cols));
    const homes: Home[] = books.map((book, i) => ({ book, x: (width / cols) * ((i % cols) + 0.5), y: CELL * (Math.floor(i / cols) + 0.5) + (cols > 1 && i % 2 ? 14 : 0) }));
    const stars: Placed[] = [];
    for (const h of homes) {
      const mine = (sky?.nodes ?? []).filter((n) => n.type !== "book" && n.book_id === h.book.book_id).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
      let last = -1;
      mine.forEach((n, i) => {
        const a = Math.max((n.at ?? 0) * TAU, last + 0.09);
        last = a;
        const r = R + [0, -24, 20, -42, 36][i % 5];
        stars.push({ ...n, a, ...polar(h.x, h.y, a, r) });
      });
    }
    const byId = new Map<string, { x: number; y: number }>(stars.map((s) => [s.id, s]));
    homes.forEach((h) => byId.set(h.book.id, h));
    // names that fit without covering another name, a dot or a book's centre; the rest show on hover
    const taken = [...stars.map((s) => [s.x - 5, s.y - 5, s.x + 5, s.y + 5]), ...homes.map((h) => [h.x - 60, h.y - 8, h.x + 60, h.y + 40])];
    const names = new Map<string, "start" | "end">();
    if (stars.length < 40) {
      for (const s of [...stars].filter((n) => n.type === "person" && n.weight >= 2).sort((a, b) => b.weight - a.weight)) {
        const w = Math.min(s.label.length, 23) * 5.4;
        const sides: ("start" | "end")[] = Math.sin(s.a) >= 0 ? ["start", "end"] : ["end", "start"];
        for (const side of sides) {
          const x = side === "start" ? s.x + 9 : s.x - 9 - w;
          const box = [x, s.y - 7, x + w, s.y + 5];
          if (x < 0 || x + w > width || taken.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue;
          taken.push(box);
          names.set(s.id, side);
          break;
        }
      }
    }
    return { homes, stars, byId, names, height: Math.max(CELL, rows * CELL + 20) };
  }, [sky, width]);

  const near = useMemo(() => {
    if (!focus || !sky) return null;
    const s = new Set([focus]);
    sky.links.forEach((l) => {
      if (l.source === focus) s.add(l.target);
      if (l.target === focus) s.add(l.source);
    });
    return s;
  }, [focus, sky]);

  const picked = layout.stars.find((s) => s.id === focus);
  const counts = sky?.counts ?? {};
  const visible = (id: string) => !hidden.includes(layout.stars.find((s) => s.id === id)?.type as Kind);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="readout">
          <Count value={counts.book ?? 0} /> {counts.book === 1 ? t("you.book", "BOOK") : t("you.books", "BOOKS")} · <Count value={counts.person ?? 0} /> {counts.person === 1 ? t("brain.person", "PERSON") : t("brain.people", "PEOPLE")} · <Count value={counts.question ?? 0} /> {counts.question === 1 ? t("brain.open_question", "OPEN QUESTION") : t("brain.open_questions", "OPEN QUESTIONS")}
        </p>
        <Button disabled={busy || (counts.book ?? 0) < 2} onClick={() => load(true)}>{busy ? <Ink label={t("you.echoes_wait", "listening across books…")} /> : <><Sparkles size={13} /> {t("you.find_echoes", "Find echoes")}</>}</Button>
      </div>
      {sky && (counts.book ?? 0) < 2 && <p className="text-right text-xs text-ivory-3">{t("you.echoes_need", "Echoes link two books. Read a second one to use this.")}</p>}
      <div
        ref={wrap}
        className="relative overflow-hidden rounded-2xl border border-line bg-[radial-gradient(120%_80%_at_50%_0%,rgba(255,247,240,0.06),transparent_70%)]"
        onPointerMove={(e) => {
          if (reduce) return;
          const r = e.currentTarget.getBoundingClientRect();
          px.set(((e.clientX - r.left) / r.width - 0.5) * 16);
          py.set(((e.clientY - r.top) / r.height - 0.5) * 16);
        }}
        onClick={() => setFocus(null)}
      >
        <svg width={width} height={layout.height} role="img" aria-label={sky?.readout ?? "Your library as a night sky"}>
          <motion.g style={{ x: nx, y: ny }} aria-hidden>
            {Array.from({ length: 90 }, (_, i) => (
              <motion.circle key={i} cx={rand(i) * width} cy={rand(i + 300) * layout.height} r={0.4 + rand(i + 600)} fill="#f2ebe3" initial={{ opacity: 0.12 }} animate={reduce || i % 6 ? { opacity: 0.08 + rand(i + 9) * 0.2 } : { opacity: [0.08, 0.5, 0.08] }} transition={i % 6 ? undefined : { duration: 4 + rand(i) * 5, repeat: Infinity }} />
            ))}
          </motion.g>
          <motion.g style={{ x: px, y: py }}>
            {sky?.links.map((l, i) => {
              const a = layout.byId.get(l.source);
              const b = layout.byId.get(l.target);
              if (!a || !b || l.kind === "in" || l.kind === "asks" || !visible(l.source) || !visible(l.target)) return null;
              const lit = near?.has(l.source) && near.has(l.target);
              const cross = l.kind !== "met";
              const d = `M${a.x} ${a.y} Q${(a.x + b.x) / 2} ${(a.y + b.y) / 2 - (cross ? 60 : 0)} ${b.x} ${b.y}`;
              return (
                <g key={i} opacity={near ? (lit ? 1 : 0.08) : cross ? 0.5 : 0.18}>
                  <motion.path d={d} fill="none" stroke="#f2ebe3" strokeWidth={lit ? 1.4 : 0.8} strokeDasharray={l.kind === "echo" ? "3 5" : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.4, delay: 0.5 }} />
                  {lit && l.label && <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 34} textAnchor="middle" className="fill-ivory-2 font-mono text-[9px]">{l.label}</text>}
                </g>
              );
            })}
            {layout.homes.map(({ x, y, book }) => {
              const now = book.book_id === current;
              const read = book.finished ? 1 : Math.max(0.01, book.progress ?? 0);
              const here = polar(x, y, read * TAU, R);
              const title = book.label.length > 22 ? `${book.label.slice(0, 20)}…` : book.label;
              return (
                <g key={book.id} opacity={near && !layout.stars.some((s) => s.book_id === book.book_id && near.has(s.id)) ? 0.35 : 1}>
                  <circle cx={x} cy={y} r={R} fill="none" stroke="rgba(var(--wash),0.1)" strokeDasharray="1 5" />
                  <motion.path d={arc(x, y, R, read)} fill="none" stroke={now ? "var(--maroon-3)" : "rgba(var(--wash),0.4)"} strokeWidth={now ? 1.6 : 1} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }} />
                  {!book.finished && <motion.circle cx={here.x} cy={here.y} r={3.5} fill={now ? "var(--maroon-3)" : "#bfb2aa"} animate={now && !reduce ? { r: [3, 5, 3] } : undefined} transition={{ duration: 2.4, repeat: Infinity }} />}
                  <circle cx={x} cy={y} r={20} fill={now ? "var(--maroon-2)" : "#f2ebe3"} opacity={0.08} />
                  <circle cx={x} cy={y} r={6} fill={now ? "var(--maroon-3)" : "#f2ebe3"} />
                  <text x={x} y={y + 24} textAnchor="middle" className="fill-ivory font-serif text-[14px] italic">{title}</text>
                  <text x={x} y={y + 38} textAnchor="middle" className="fill-ivory-3 font-mono text-[9px]">{book.finished ? "FINISHED" : `${Math.round((book.progress ?? 0) * 100)}% READ`}</text>
                </g>
              );
            })}
            {layout.stars.map((s, i) => {
              if (hidden.includes(s.type as Kind)) return null;
              const on = focus === s.id;
              return (
                <motion.g
                  key={s.id}
                  role="button"
                  tabIndex={0}
                  aria-label={s.about ? `${s.label}: ${s.about}` : s.label}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: near && !near.has(s.id) ? 0.15 : 1 }}
                  transition={{ delay: near ? 0 : 0.3 + Math.min(i, 30) * 0.04 }}
                  onPointerEnter={() => setFocus(s.id)}
                  onFocus={() => setFocus(s.id)}
                  onClick={(e) => { e.stopPropagation(); setFocus(s.id); }}
                  className="cursor-pointer outline-none"
                >
                  <circle cx={s.x} cy={s.y} r={11} fill="#f2ebe3" opacity={on ? 0.12 : 0} />
                  <Shape kind={s.type as Kind} x={s.x} y={s.y} r={Math.min(5, 2.4 + s.weight * 0.4)} />
                </motion.g>
              );
            })}
            {layout.stars.map((s) => {
              const on = focus === s.id;
              const side = layout.names.get(s.id) ?? (on ? (Math.sin(s.a) >= 0 ? "start" : "end") : null);
              if (!side || hidden.includes(s.type as Kind) || (near && !near.has(s.id))) return null;
              return <text key={s.id} x={s.x + (side === "start" ? 9 : -9)} y={s.y + 3} textAnchor={side} stroke="var(--color-room, #14080b)" strokeWidth={3} paintOrder="stroke" className="pointer-events-none fill-ivory-2 text-[10px]">{s.label.length > 24 ? `${s.label.slice(0, 22)}…` : s.label}</text>;
            })}
          </motion.g>
        </svg>
        {!sky && !error && <div className="absolute inset-0 grid place-items-center"><Ink label="waiting for the stars…" /></div>}
      </div>
      {error && <ErrorLine onRetry={() => load(false)}>{error}</ErrorLine>}
      {sky && !sky.nodes.length && <Empty>Read a few pages; the people and places you meet come out here as stars.</Empty>}
      <AnimatePresence>
        {picked && (
          <motion.div key={picked.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="rounded-xl border border-line-2 p-3">
            <Kicker>{picked.type}</Kicker>
            <p className="font-serif text-lg text-ivory">{picked.label}</p>
            {picked.about && <p className="text-sm text-ivory-2">{picked.about}</p>}
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex flex-wrap gap-2">
        {KINDS.map((k) => (
          <button key={k.id} aria-pressed={!hidden.includes(k.id)} onClick={() => setHidden((h) => (h.includes(k.id) ? h.filter((x) => x !== k.id) : [...h, k.id]))} className={cx("readout flex items-center gap-1.5 rounded-full border px-2.5 py-1", hidden.includes(k.id) ? "border-line opacity-40" : "border-line-2")}>
            <svg width={10} height={10} aria-hidden><Shape kind={k.id} x={5} y={5} r={3} /></svg>
            {k.label.toUpperCase()} {counts[k.id] ?? 0}
          </button>
        ))}
      </div>
    </div>
  );
}
