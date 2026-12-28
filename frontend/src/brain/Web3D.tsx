import { AnimatePresence, motion, useAnimationFrame, useReducedMotion } from "motion/react";
import { MessagesSquare, Pause, Play } from "lucide-react";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";
import { useEffect, useMemo, useRef, useState } from "react";
import type { RelKind, RelLink, Relations } from "@/lib/api-fiction";
import { Count, Scramble } from "@/ui/fx";
import { softSpring, spring } from "@/ui/kit";
import { Adapted } from "@/ui/Adapted";
import { t, useT } from "@/i18n";

/**
 * The relationship web in depth (PRD 6.3: calm, no bloom). People are laid out by force, given
 * depth (the most connected sit near the middle, the rest drift front and back), and the whole web
 * sways slowly so it reads as a space you can look into. Drag to turn it. Far people soften and
 * dim; near ones are crisp. The time scrubber replays the story: people appear and bonds draw in
 * the order the book introduced them. Nothing past the reader's position exists here.
 */

export const KIND: Record<RelKind, { stroke: string; dash?: string; label: string }> = {
  romance: { stroke: "226,100,120", label: "romance" },
  family: { stroke: "255,248,246", label: "family" },
  friendship: { stroke: "214,200,198", label: "friendship" },
  rivalry: { stroke: "226,100,120", dash: "6 6", label: "rivalry" },
  acquaintance: { stroke: "160,150,150", dash: "2 5", label: "acquaintance" },
  work: { stroke: "190,180,180", dash: "9 4", label: "work" },
  other: { stroke: "150,140,140", label: "other" },
};

type N = SimulationNodeDatum & { id: string; about: string; first_pos: number; first_chapter: number; deg: number; z: number; fam: string | null };

const TITLE = /^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Lord|Colonel|Captain)\.?\s+/i;
function surname(n: string) {
  const w = n.replace(TITLE, "").split(/\s+/);
  const last = w[w.length - 1];
  return last && /^[A-Z][a-z]{2,}$/.test(last) && (w.length > 1 || TITLE.test(n)) ? last : null;
}

/** Families: people joined by a family bond, or sharing a surname. Returns name -> family label. */
function families(rel: Relations) {
  const parent: Record<string, string> = {};
  const find = (x: string): string => (parent[x] === x || parent[x] == null ? (parent[x] = x) : (parent[x] = find(parent[x])));
  const join = (a: string, b: string) => (parent[find(a)] = find(b));
  for (const n of rel.nodes) find(n.name);
  for (const l of rel.links) if (l.kind === "family") join(l.a, l.b);
  const bySur: Record<string, string> = {};
  for (const n of rel.nodes) {
    const s = surname(n.name);
    if (!s) continue;
    if (bySur[s]) join(n.name, bySur[s]);
    else bySur[s] = n.name;
  }
  const groups: Record<string, string[]> = {};
  for (const n of rel.nodes) (groups[find(n.name)] ??= []).push(n.name);
  const out: Record<string, string | null> = {};
  for (const members of Object.values(groups)) {
    if (members.length < 2) {
      out[members[0]] = null;
      continue;
    }
    const counts: Record<string, number> = {};
    for (const m of members) {
      const s = surname(m);
      if (s) counts[s] = (counts[s] ?? 0) + 1;
    }
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const label = top ? `The ${top}${top.endsWith("s") ? "es" : "s"}` : `${members[0].replace(TITLE, "")}'s family`;
    for (const m of members) out[m] = label;
  }
  return out;
}

function hash(s: string) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0;
  return Math.abs(h);
}
function initials(n: string) {
  const t = n.match(/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Lord|Colonel|Captain)\.?\s+/i);
  const w = n.slice(t?.[0].length ?? 0).split(/\s+/);
  if (t && w.length === 1) return `${t[1]} ${w[0][0]}`;
  return (w[0]?.[0] ?? "") + (w.length > 1 ? w[w.length - 1][0] : "");
}

const W = 1300, H = 640, F = 1100;

export function Web3D({ rel, favourites, onTalk, bookId }: { rel: Relations; favourites: string[]; onTalk: (n: string) => void; bookId?: string }) {
  const reduce = useReducedMotion();
  const [hover, setHover] = useState<string | null>(null);
  const [hoverLink, setHoverLink] = useState<string | null>(null);
  const [mouse, setMouse] = useState({ x: 0, y: 0, w: 1200, h: 600, cy: 300 });
  // RM4: the web opens on the person this reader asks about most, already lit, dossier ready
  const openOn = favourites.find((f) => rel.nodes.some((n) => n.name === f)) ?? null;
  useT();
  const [picked, setPicked] = useState<string | null>(openOn);
  const maxPos = rel.position;
  const minPos = Math.min(...rel.nodes.map((n) => n.first_pos), maxPos);
  const [at, setAt] = useState(maxPos);
  const [playing, setPlaying] = useState(false);

  // orientation: a slow sway plus whatever the reader drags in
  const [rot, setRot] = useState({ t: 0, p: -0.22 });
  const drag = useRef<{ x: number; y: number; t: number; p: number } | null>(null);
  const offset = useRef({ t: 0, p: 0 });
  useAnimationFrame((time) => {
    if (reduce || drag.current) return;
    const still = picked != null;
    if (!still) setRot({ t: Math.sin(time * 0.00011) * 0.6 + offset.current.t, p: -0.22 + Math.sin(time * 0.00007) * 0.06 + offset.current.p });
  });

  const nodes = useMemo(() => {
    const deg: Record<string, number> = {};
    for (const l of rel.links) {
      deg[l.a] = (deg[l.a] ?? 0) + 1;
      deg[l.b] = (deg[l.b] ?? 0) + 1;
    }
    const maxDeg = Math.max(1, ...Object.values(deg));
    // families sit together, each around its own spot on a wide ring, at its own depth
    const fam = families(rel);
    // biggest family first: it sits at the front and centre of the depth
    const size = (f: string) => Object.values(fam).filter((x) => x === f).length;
    const labels = ([...new Set(Object.values(fam).filter(Boolean))] as string[]).sort((a, b) => size(b) - size(a));
    const anchor: Record<string, { x: number; y: number; z: number }> = {};
    labels.forEach((f, i) => {
      const a = (i / Math.max(labels.length, 1)) * Math.PI * 2 + 0.6;
      anchor[f] = { x: W / 2 + Math.cos(a) * 520, y: H / 2 + Math.sin(a) * 300, z: i === 0 ? 0 : Math.sin(a * 1.7) * 160 };
    });
    const ns: N[] = rel.nodes.map((n, i) => ({
      id: n.name,
      about: n.about,
      first_pos: n.first_pos,
      first_chapter: n.first_chapter,
      deg: deg[n.name] ?? 0,
      fam: fam[n.name] ?? null,
      z: fam[n.name]
        ? anchor[fam[n.name]!].z + ((hash(n.name) % 100) / 100 - 0.5) * 120
        : ((hash(n.name) % 1000) / 1000 - 0.5) * 620 * (0.3 + 0.7 * (1 - (deg[n.name] ?? 0) / maxDeg)),
      x: fam[n.name] ? anchor[fam[n.name]!].x : W / 2 + Math.cos(i) * 300,
      y: fam[n.name] ? anchor[fam[n.name]!].y : H / 2 + Math.sin(i) * 300,
    }));
    const links = rel.links.filter((l) => ns.some((n) => n.id === l.a) && ns.some((n) => n.id === l.b)).map((l) => ({ source: l.a, target: l.b }));
    const sim = forceSimulation(ns)
      .force("link", forceLink<N, { source: string; target: string }>(links).id((d) => d.id).distance(260).strength(0.18))
      .force("charge", forceManyBody().strength(-2800))
      .force("center", forceCenter(W / 2, H / 2))
      .force("x", forceX<N>((d) => (d.fam ? anchor[d.fam].x : W / 2)).strength((d) => (d.fam ? 0.1 : 0.06)))
      .force("y", forceY<N>((d) => (d.fam ? anchor[d.fam].y : H / 2)).strength((d) => (d.fam ? 0.1 : 0.09)))
      .force("collide", forceCollide<N>().radius((d) => 88 + d.deg * 3))
      .stop();
    for (let i = 0; i < 500; i++) sim.tick();
    // fit to the frame
    const xs = ns.map((n) => n.x!), ys = ns.map((n) => n.y!);
    // fit the middle 80% to the frame; stragglers are eased in toward the edge instead of squeezing everyone
    const q = (v: number[], f: number) => [...v].sort((a, b) => a - b)[Math.round((v.length - 1) * f)];
    const x0 = q(xs, 0.1), x1 = q(xs, 0.9), y0 = q(ys, 0.1), y1 = q(ys, 0.9);
    // stretch each axis to the frame (within limits) so nobody is squeezed by a far outlier
    const kx = Math.min((W - 200) / Math.max(x1 - x0, 1), 3), ky = Math.min((H - 110) / Math.max(y1 - y0, 1), 3);
    for (const n of ns) {
      const soft = (v: number, lim: number) => (Math.abs(v) <= lim * 0.8 ? v : Math.sign(v) * (lim * 0.8 + lim * 0.2 * Math.tanh((Math.abs(v) - lim * 0.8) / (lim * 0.2))));
      n.x = soft((n.x! - (x0 + x1) / 2) * kx * 0.8, (W - 200) / 2);
      n.y = soft((n.y! - (y0 + y1) / 2) * ky * 0.8, (H - 110) / 2);
    }
    return ns;
  }, [rel]);

  // project every person through the current orientation
  const proj = useMemo(() => {
    const ct = Math.cos(rot.t), st = Math.sin(rot.t), cp = Math.cos(rot.p), sp = Math.sin(rot.p);
    const out: Record<string, { x: number; y: number; s: number; d: number }> = {};
    for (const n of nodes) {
      const xr = n.x! * ct - n.z * st;
      const zr = n.x! * st + n.z * ct;
      const yr = n.y! * cp - zr * sp;
      const z2 = n.y! * sp + zr * cp;
      const s = F / (F + z2);
      out[n.id] = { x: W / 2 + xr * s, y: H / 2 + yr * s, s, d: Math.max(0, Math.min(1, (z2 + 360) / 720)) };
    }
    return out;
  }, [nodes, rot]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 10000);
      setAt(Math.round(minPos + (maxPos - minPos) * k));
      if (k < 1) raf = requestAnimationFrame(step);
      else setPlaying(false);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, minPos, maxPos]);

  const linkState = (l: RelLink) => {
    const snap = [...l.history].reverse().find((h) => h.pos <= at);
    return snap ? { kind: snap.kind, label: snap.label, weather: snap.weather } : l.since_pos <= at ? { kind: l.kind, label: l.label, weather: l.weather } : null;
  };
  const focus = picked ?? hover;
  const near = useMemo(() => {
    if (!focus) return null;
    const s = new Set([focus]);
    for (const l of rel.links) {
      if (l.a === focus) s.add(l.b);
      if (l.b === focus) s.add(l.a);
    }
    return s;
  }, [focus, rel.links]);
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const order = [...nodes].sort((a, b) => proj[b.id].d - proj[a.id].d);
  const atChapter = [...rel.chapters].reverse().find((c) => c.start <= at) ?? rel.chapters[0];
  const pickedNode = picked ? byId[picked] : null;
  const pickedLinks = picked ? rel.links.filter((l) => (l.a === picked || l.b === picked) && l.since_pos <= at) : [];
  const visible = nodes.filter((n) => n.first_pos <= at);

  return (
    <div className="relative">
      {openOn && (
        <div className="absolute -top-2 left-1/2 z-20 -translate-x-1/2">
          <Adapted book={bookId} what={`opened on ${openOn}`} why="You ask about them most, so the web starts there." />
        </div>
      )}
      <div
        className="relative cursor-grab touch-none select-none active:cursor-grabbing"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setMouse({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, cy: e.clientY });
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, t: rot.t, p: rot.p };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const t = drag.current.t + (e.clientX - drag.current.x) * 0.006;
          const p = Math.max(-0.8, Math.min(0.5, drag.current.p - (e.clientY - drag.current.y) * 0.004));
          setRot({ t, p });
        }}
        onPointerUp={() => {
          if (drag.current) offset.current = { t: rot.t - Math.sin(performance.now() * 0.00011) * 0.6, p: rot.p + 0.22 - Math.sin(performance.now() * 0.00007) * 0.06 };
          drag.current = null;
        }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[max(320px,calc(100dvh-330px))] w-full" onClick={() => setPicked(null)}>
          <defs>
            <radialGradient id="sphere" cx="38%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#3d2328" />
              <stop offset="55%" stopColor="#170c0f" />
              <stop offset="100%" stopColor="#060304" />
            </radialGradient>
            <radialGradient id="sphereFav" cx="38%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#7a2232" />
              <stop offset="55%" stopColor="#2a0c13" />
              <stop offset="100%" stopColor="#0a0305" />
            </radialGradient>
            <radialGradient id="halo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(var(--glow-deep),0.22)" />
              <stop offset="100%" stopColor="rgba(var(--glow-deep),0)" />
            </radialGradient>
            <radialGradient id="core" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(var(--glow-deep),0.28)" />
              <stop offset="100%" stopColor="rgba(var(--glow-deep),0)" />
            </radialGradient>
            {[1, 2, 3].map((b) => (
              <filter key={b} id={`dof${b}`} x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation={b * 0.9} />
              </filter>
            ))}
          </defs>
          {/* a faint floor and a warm core give the space depth */}
          <ellipse cx={W / 2} cy={H / 2} rx={420} ry={260} fill="url(#core)" />
          {[1, 2, 3, 4].map((r) => (
            <ellipse key={r} cx={W / 2} cy={H * 0.86} rx={150 * r * (1 + Math.sin(rot.t) * 0.04)} ry={22 * r * (0.6 - rot.p * 0.8)} fill="none" stroke={`rgba(255,248,246,${0.07 - r * 0.012})`} />
          ))}

          {/* family halos: a soft pool of light under each family, named */}
          {(() => {
            const groups: Record<string, { x: number; y: number }[]> = {};
            for (const n of nodes) if (n.fam && n.first_pos <= at) (groups[n.fam] ??= []).push(proj[n.id]);
            return Object.entries(groups)
              .filter(([, ps]) => ps.length > 1)
              .map(([f, ps]) => {
                const cx = ps.reduce((a, p) => a + p.x, 0) / ps.length, cy = ps.reduce((a, p) => a + p.y, 0) / ps.length;
                const rx = Math.max(...ps.map((p) => Math.abs(p.x - cx))) + 70, ry = Math.max(...ps.map((p) => Math.abs(p.y - cy))) + 60;
                const lit = focus != null && nodes.some((n) => n.id === focus && n.fam === f);
                return (
                  <g key={f} style={{ pointerEvents: "none" }}>
                    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="url(#halo)" opacity={lit ? 1 : 0.7} />
                    <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke={`rgba(var(--glow),${lit ? 0.4 : 0.16})`} strokeDasharray="2 6" />
                    <text x={cx} y={cy - ry - 8} textAnchor="middle" className="fill-maroon-3 font-mono uppercase" style={{ fontSize: 11, letterSpacing: "0.25em" }}>
                      {f}
                    </text>
                  </g>
                );
              });
          })()}

          {/* bonds */}
          {rel.links.map((l) => {
            const s = linkState(l);
            const a = proj[l.a], b = proj[l.b];
            if (!a || !b || !byId[l.a] || !byId[l.b]) return null;
            const k = s ? KIND[s.kind] ?? KIND.other : KIND.other;
            const dim = focus != null && l.a !== focus && l.b !== focus;
            const depth = (a.d + b.d) / 2;
            const alpha = s ? (dim ? 0.05 : (s.kind === "acquaintance" ? 0.35 : 0.85) * (1 - depth * 0.6)) : 0;
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, dx = b.x - a.x, dy = b.y - a.y;
            const d = `M${a.x},${a.y} Q${mx - dy * 0.1},${my + dx * 0.1} ${b.x},${b.y}`;
            return (
              <g key={l.id} onMouseEnter={() => s && setHoverLink(l.id)} onMouseLeave={() => setHoverLink(null)} style={{ cursor: "help" }}>
                {/* a wide invisible track so a thin bond is easy to hover */}
                {s && <path d={d} fill="none" stroke="transparent" strokeWidth={14} />}
                {hoverLink === l.id && <path d={d} fill="none" stroke={`rgba(${k.stroke},0.35)`} strokeWidth={7} style={{ filter: "blur(3px)" }} />}
                <motion.path d={d} fill="none" stroke={`rgba(${k.stroke},${alpha})`} strokeWidth={(s?.kind === "romance" ? 2 : 1.2) * ((a.s + b.s) / 2)} strokeDasharray={k.dash} initial={false} animate={{ pathLength: s ? 1 : 0 }} transition={{ duration: 1, ease: [0.22, 1, 0.36, 1] }} />
                {s?.weather === "storm" && !dim && <motion.circle r={2.4} fill="rgb(226,100,120)" style={{ offsetPath: `path("${d}")` }} animate={{ offsetDistance: ["0%", "100%"] }} transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }} />}
              </g>
            );
          })}

          {/* people, far first */}
          {order.map((n) => {
            const p = proj[n.id];
            const shown = n.first_pos <= at;
            const r = (18 + Math.min(n.deg, 8) * 1.8) * p.s;
            const dim = near && !near.has(n.id);
            const isFocus = focus === n.id;
            const fav = favourites.includes(n.id);
            const blur = isFocus ? 0 : p.d > 0.78 ? 3 : p.d > 0.62 ? 2 : p.d > 0.5 ? 1 : 0;
            return (
              <motion.g
                key={n.id}
                initial={false}
                animate={{ opacity: shown ? (dim ? 0.14 : 1 - p.d * 0.45) : 0, scale: shown ? 1 : 0.2 }}
                transition={shown ? { ...spring, damping: 14 } : { duration: 0.3 }}
                style={{ transformOrigin: `${p.x}px ${p.y}px`, cursor: "pointer", pointerEvents: shown ? "auto" : "none" }}
                onMouseEnter={() => setHover(n.id)}
                onMouseLeave={() => setHover(null)}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  setPicked((x) => (x === n.id ? null : n.id));
                }}
              >
                <g filter={blur ? `url(#dof${blur})` : undefined}>
                {(isFocus || fav) && <circle cx={p.x} cy={p.y} r={r + 9} fill="none" stroke={isFocus ? "rgba(var(--glow),0.9)" : "rgba(var(--glow),0.45)"} strokeWidth={1} strokeDasharray={fav && !isFocus ? "2 4" : undefined} />}
                <ellipse cx={p.x} cy={p.y + r * 1.25} rx={r * 0.75} ry={r * 0.16} fill="rgba(0,0,0,0.55)" />
                <circle cx={p.x} cy={p.y} r={r} fill={fav ? "url(#sphereFav)" : "url(#sphere)"} />
                {/* rim light from above */}
                <path d={`M${p.x - r * 0.8},${p.y - r * 0.55} A${r},${r} 0 0 1 ${p.x + r * 0.8},${p.y - r * 0.55}`} fill="none" stroke="rgba(255,250,248,0.55)" strokeWidth={1} />
                <text x={p.x} y={p.y + 4.5 * p.s} textAnchor="middle" className="fill-ivory font-serif" style={{ fontSize: 14 * p.s }}>
                  {initials(n.id)}
                </text>
                </g>
                {(p.s > 0.92 || isFocus || near?.has(n.id) || nodes.length <= 8) && (
                  <text x={p.x} y={p.y + r + 17} textAnchor="middle" className="fill-ivory-2 font-serif" style={{ fontSize: 19 * Math.max(p.s, 0.9), paintOrder: "stroke", stroke: "#060405", strokeWidth: 5 }}>
                    {n.id}
                  </text>
                )}
              </motion.g>
            );
          })}
        </svg>

        {/* readouts */}
        <div className="pointer-events-none absolute top-2 left-2 space-y-4">
          <div className="flex gap-6">
            <span>
              <Count value={visible.length} className="block font-mono text-3xl text-ivory" />
              <span className="readout text-[9px]">{visible.length === 1 ? t("brain.person_linked", "PERSON WITH A BOND") : t("brain.people_linked", "PEOPLE WITH A BOND")}</span>
            </span>
            <span>
              <Count value={rel.links.filter((l) => linkState(l)).length} className="block font-mono text-3xl text-ivory" />
              <span className="readout text-[9px]">{rel.links.filter((l) => linkState(l)).length === 1 ? t("brain.bond", "BOND") : t("brain.bonds", "BONDS")}</span>
            </span>
          </div>
          <div className="space-y-1">
            {(["romance", "family", "friendship", "rivalry", "acquaintance"] as RelKind[]).map((k) => (
              <div key={k} className="readout flex items-center gap-2 text-[9.5px]">
                <svg width="22" height="4">
                  <line x1="0" y1="2" x2="22" y2="2" stroke={`rgb(${KIND[k].stroke})`} strokeWidth="1.5" strokeDasharray={KIND[k].dash} />
                </svg>
                {KIND[k].label.toUpperCase()}
              </div>
            ))}
            <div className="readout flex items-center gap-2 text-[9.5px]">
              <span className="mx-2 h-1.5 w-1.5 rounded-full bg-maroon-3" /> {t("brain.tense", "TENSE RIGHT NOW")}
            </div>
            {favourites.length > 0 && (
              <div className="readout flex items-center gap-2 text-[9.5px] text-maroon-3">
                <span className="mx-1.5 h-2.5 w-2.5 rounded-full border border-dashed border-maroon-3" /> {t("brain.asking_about", "WHO YOU KEEP ASKING ABOUT")}
              </div>
            )}
          </div>
        </div>
        <div className="readout pointer-events-none absolute right-3 bottom-3 text-[9.5px]">{t("brain.web_help", "HOVER A PERSON OR A BOND · DRAG TO TURN · TAP SOMEONE")}</div>

        {/* hover: the whole story of a bond, or everyone a person is bound to, with the key */}
        <AnimatePresence>
          {!picked && (hoverLink || hover) && !drag.current && (
            <HoverCard key={hoverLink ?? hover!} x={mouse.x} y={mouse.y} w={mouse.w} h={mouse.h} cy={mouse.cy}>
              {hoverLink ? (
                <BondStory link={rel.links.find((l) => l.id === hoverLink)!} at={at} chapters={rel.chapters} />
              ) : (
                <PersonBonds name={hover!} about={byId[hover!]?.about} first={byId[hover!]?.first_chapter} links={rel.links.filter((l) => (l.a === hover || l.b === hover) && linkState(l))} state={linkState} fav={favourites.includes(hover!)} />
              )}
            </HoverCard>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {pickedNode && (
            <motion.aside
              key={pickedNode.id}
              initial={{ opacity: 0, x: 30, filter: "blur(8px)" }}
              animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, x: 20 }}
              transition={softSpring}
              onPointerDown={(e) => e.stopPropagation()}
              className="scroll-thin absolute top-2 right-2 max-h-[64vh] w-[330px] cursor-auto overflow-y-auto rounded-xl border border-line-2 bg-room-2/92 p-5 backdrop-blur-2xl"
            >
              <div className="readout flex justify-between text-[9.5px]">
                <span>DOSSIER · P-{String(nodes.indexOf(pickedNode) + 1).padStart(2, "0")}</span>
                <span>MET IN CH {pickedNode.first_chapter}</span>
              </div>
              <h3 className="mt-1.5 font-serif text-3xl text-ivory">
                <Scramble text={pickedNode.id} duration={500} />
              </h3>
              {favourites.includes(pickedNode.id) && <div className="readout mt-1 text-maroon-3">YOU KEEP COMING BACK TO THEM</div>}
              {pickedNode.about && <p className="mt-2 font-serif text-[15px] leading-relaxed text-ivory-2">{pickedNode.about}</p>}
              {pickedLinks.length > 0 && (
                <div className="mt-4 space-y-2.5">
                  <div className="readout text-[9.5px]">BOUND TO</div>
                  {pickedLinks.slice(0, 7).map((l, i) => {
                    const other = l.a === pickedNode.id ? l.b : l.a;
                    const s = linkState(l)!;
                    return (
                      <motion.button key={l.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ ...spring, delay: 0.05 * i }} onClick={() => setPicked(other)} className="block w-full text-left">
                        <span className="font-serif text-[15px] text-ivory hover:text-maroon-3">{other}</span>
                        <span className="readout line-clamp-1 block text-[10px]" style={{ color: `rgb(${KIND[s.kind]?.stroke ?? KIND.other.stroke})` }}>
                          {s.label}
                          {l.history.length > 1 ? ` · changed ${l.history.length - 1}×` : ""}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              )}
              <button onClick={() => onTalk(pickedNode.id)} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-maroon py-2 text-sm text-ivory hover:bg-maroon-2">
                <MessagesSquare size={14} /> Talk to {/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Lord|Colonel|Captain)\b/i.test(pickedNode.id) ? pickedNode.id : pickedNode.id.split(" ")[0]}
              </button>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* time: watch the web grow */}
      <div className="mx-auto mt-2 flex max-w-3xl items-center gap-4">
        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            if (!playing && at >= maxPos) setAt(minPos);
            setPlaying((p) => !p);
          }}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-maroon text-ivory shadow-[0_0_30px_-6px_rgba(var(--glow),0.8)]"
          aria-label={playing ? "Pause" : "Replay the story"}
        >
          {playing ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
        </motion.button>
        <div className="flex-1">
          <div className="relative h-6">
            {rel.chapters
              .filter((c) => c.start <= maxPos)
              .map((c) => (
                <span key={c.index} className="absolute top-0 h-6 w-px bg-line-2" style={{ left: `${((c.start - minPos) / Math.max(maxPos - minPos, 1)) * 100}%` }} />
              ))}
            <input type="range" min={minPos} max={maxPos} value={at} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} className="absolute inset-0 w-full accent-[var(--maroon-3)]" aria-label="Move through the story" />
          </div>
          <div className="readout mt-1 flex justify-between text-[10px]">
            <span>{t("brain.first_meeting", "FIRST MEETING")}</span>
            <span className="text-ivory-2">CH {atChapter?.index} · {atChapter?.title.toUpperCase()}</span>
            <span>{t("brain.where_you_are", "WHERE YOU ARE")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

const WEATHER: Record<string, string> = { sun: "WARM", cloud: "UNSETTLED", storm: "TENSE" };

function Swatch({ kind }: { kind: RelKind }) {
  const k = KIND[kind] ?? KIND.other;
  return (
    <svg width="26" height="6" className="shrink-0">
      <line x1="0" y1="3" x2="26" y2="3" stroke={`rgb(${k.stroke})`} strokeWidth="2" strokeDasharray={k.dash} />
    </svg>
  );
}

function HoverCard({ x, y, w, h, cy, children }: { x: number; y: number; w: number; h: number; cy: number; children: React.ReactNode }) {
  const left = x > w - 380;
  const up = cy > innerHeight * 0.5;
  const maxHeight = up ? cy - 70 : innerHeight - cy - 24;
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.92, y: 8, filter: "blur(6px)" }}
      animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.12 } }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className="pointer-events-none absolute z-20 w-[340px] overflow-hidden rounded-2xl border border-maroon-3/30 bg-[rgba(18,6,9,0.94)] p-5 shadow-[0_30px_80px_-20px_rgba(0,0,0,1),0_0_60px_-20px_rgba(var(--glow-deep),0.6)] backdrop-blur-2xl"
      style={{ left: left ? x - 360 : x + 22, maxHeight, ...(up ? { bottom: h - y - 30 } : { top: y - 30 }), transformOrigin: `${left ? "100%" : "0"} ${up ? "100%" : "0"}` }}
    >
      <div aria-hidden className="absolute -top-16 left-1/2 h-32 w-52 -translate-x-1/2 rounded-full bg-maroon/50 blur-3xl" />
      <div className="relative">{children}</div>
    </motion.div>
  );
}

/** One bond: who, what it is now, how it got here (each change the book has shown), and the key. */
function BondStory({ link, at, chapters }: { link: RelLink; at: number; chapters: Relations["chapters"] }) {
  const steps = (link.history.length ? link.history : [{ pos: link.since_pos, chapter: link.since_chapter, kind: link.kind, label: link.label, weather: link.weather }]).filter((h) => h.pos <= at);
  const now = steps[steps.length - 1];
  if (!now) return null;
  const k = KIND[now.kind] ?? KIND.other;
  return (
    <>
      <div className="readout flex items-center justify-between text-[9.5px]">
        <span className="flex items-center gap-2" style={{ color: `rgb(${k.stroke})` }}>
          <Swatch kind={now.kind} /> {k.label.toUpperCase()}
        </span>
        <span>{WEATHER[now.weather] ?? ""}</span>
      </div>
      <div className="mt-2 font-serif text-[26px] leading-tight text-ivory">
        <Scramble text={link.a} duration={380} />
        <span className="mx-2 text-maroon-3">⟷</span>
        <Scramble text={link.b} duration={380} delay={120} />
      </div>
      <p className="mt-2 font-serif text-[16px] leading-snug text-ivory-2 italic">{now.label}</p>
      {steps.length > 1 && (
        <ol className="mt-4 space-y-2 border-l border-maroon-3/40 pl-4">
          {steps.map((h, i) => (
            <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.08 * i }} className="relative">
              <span className="absolute top-1.5 -left-[20.5px] h-2 w-2 rounded-full border border-maroon-3 bg-[#120609]" />
              <span className="readout flex items-center gap-2 text-[9px]">
                CH {h.chapter} · <Swatch kind={h.kind} /> {(KIND[h.kind] ?? KIND.other).label.toUpperCase()}
              </span>
              <span className="block text-[13px] leading-snug text-ivory-2">{h.label}</span>
            </motion.li>
          ))}
        </ol>
      )}
      <div className="readout mt-4 text-[9px]">SINCE CH {link.since_chapter} · {chapters.find((c) => c.index === link.since_chapter)?.title.toUpperCase() ?? ""}</div>
    </>
  );
}

/** One person: who they are so far and every bond, each drawn in its key. */
function PersonBonds({ name, about, first, links, state, fav }: { name: string; about?: string; first?: number; links: RelLink[]; state: (l: RelLink) => { kind: RelKind; label: string; weather: string } | null; fav: boolean }) {
  return (
    <>
      <div className="readout flex justify-between text-[9.5px]">
        <span className={fav ? "text-maroon-3" : undefined}>{fav ? "YOUR FOCUS" : "IN THE WEB"}</span>
        <span>MET CH {first}</span>
      </div>
      <div className="mt-1.5 font-serif text-[28px] leading-tight text-ivory">
        <Scramble text={name} duration={420} />
      </div>
      {about && <p className="mt-1.5 line-clamp-3 font-serif text-[14.5px] leading-snug text-ivory-2">{about}</p>}
      {links.length > 0 && (
        <div className="mt-4 space-y-2">
          <div className="readout text-[9px]">BOUND TO · {links.length}</div>
          {links.slice(0, 7).map((l, i) => {
            const s = state(l)!;
            const other = l.a === name ? l.b : l.a;
            return (
              <motion.div key={l.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }} className="flex items-start gap-2.5">
                <span className="mt-2">
                  <Swatch kind={s.kind} />
                </span>
                <span className="min-w-0">
                  <span className="font-serif text-[15px] text-ivory">{other}</span>
                  <span className="readout ml-2 text-[9px]" style={{ color: `rgb(${(KIND[s.kind] ?? KIND.other).stroke})` }}>
                    {(KIND[s.kind] ?? KIND.other).label.toUpperCase()}
                    {s.weather === "storm" ? " · TENSE" : ""}
                  </span>
                  <span className="line-clamp-1 block text-[12.5px] text-ivory-3">{s.label}</span>
                </span>
              </motion.div>
            );
          })}
        </div>
      )}
      <div className="readout mt-3 text-[9px]">TAP FOR THE FULL DOSSIER</div>
    </>
  );
}
