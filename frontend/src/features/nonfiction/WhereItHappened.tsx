import { motion } from "motion/react";
import { useState } from "react";
import { nfApi, type Place, type Places } from "@/lib/api-nonfiction";
import { Count } from "@/ui/fx";
import type { FeatureProps } from "../types";
import { Card, Empty, Loaded, Outside, cx, useLoad } from "../kit";
import { Quoted } from "./bits";

const AREA = new Set(["region", "country", "state", "sea", "water", "island"]);
const W = 340;
const H = 250;

export default function WhereItHappened({ bookId, position, onJump }: FeatureProps) {
  const state = useLoad(() => nfApi.places(bookId, position), [bookId, position]);
  return (
    <Loaded state={state} label="matching old names to today's…">
      {(data) => (data.places.length ? <Atlas data={data} onJump={onJump} /> : <Empty>No places named yet. Each one you read about is pinned here.</Empty>)}
    </Loaded>
  );
}

function Atlas({ data, onJump }: { data: Places; onJump: (p: number) => void }) {
  const [sel, setSel] = useState<number | null>(null);
  const mapped = data.places.filter((p) => typeof p.lat === "number" && typeof p.lon === "number");
  const at = projector(mapped);
  const route = mapped.filter((p) => !AREA.has(p.kind ?? ""));
  const latest = route[route.length - 1];
  const chosen = data.places.find((p) => p.order === sel);
  return (
    <div className="mx-auto max-w-4xl space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="readout"><Count value={data.places.length} /> places · <Count value={mapped.length} /> mapped · dashed = unsure</span>
        <Outside>map</Outside>
      </div>
      <div className="grid items-start gap-3 md:grid-cols-[3fr_2fr]">
        {mapped.length > 0 && (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-xl border border-line bg-room-2" role="group" aria-label="Places in the book so far">
            {[1, 2, 3, 4].map((i) => (
              <g key={i} className="text-line">
                <line x1={(W / 5) * i} x2={(W / 5) * i} y1={0} y2={H} stroke="currentColor" />
                <line y1={(H / 5) * i} y2={(H / 5) * i} x1={0} x2={W} stroke="currentColor" />
              </g>
            ))}
            {route.length > 1 && (
              <motion.path d={`M${route.map((p) => `${at.x(p)},${at.y(p)}`).join(" L")}`} fill="none" stroke="currentColor" className="text-ivory-3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8 }} />
            )}
            {mapped.map((p) => {
              const area = AREA.has(p.kind ?? "");
              const now = p === latest;
              const on = sel === p.order;
              return (
                <g key={p.order} onClick={() => setSel(on ? null : p.order)} onKeyDown={(e) => e.key === "Enter" && setSel(p.order)} tabIndex={0} role="button" aria-label={p.name} className={cx("cursor-pointer", now ? "text-maroon-3" : "text-ivory-2")}>
                  <circle cx={at.x(p)} cy={at.y(p)} r={10} fill="transparent" />
                  {(area || p.confidence !== "high") && <circle cx={at.x(p)} cy={at.y(p)} r={area ? 14 : 6.5} fill="none" stroke="currentColor" strokeDasharray="2 2" strokeOpacity={area ? 0.4 : 0.8} />}
                  {!area && <circle cx={at.x(p)} cy={at.y(p)} r={now || on ? 4 : 2.5} fill="currentColor" />}
                  {(now || on || area || mapped.length < 7) && <text x={at.x(p) + 7} y={at.y(p) - 6} fontSize={9} fill="currentColor" className="font-serif">{p.modern_name || p.name}</text>}
                </g>
              );
            })}
          </svg>
        )}
        <div className="space-y-2">
          {chosen && <PlaceCard key={chosen.order} p={chosen} onJump={onJump} />}
          <ol>
            {data.places.map((p) => (
              <li key={p.order}>
                <button onClick={() => setSel(sel === p.order ? null : p.order)} className="flex w-full items-baseline gap-3 border-b border-line py-1.5 text-left hover:bg-white/[0.02]">
                  <span className="readout w-5">{p.order + 1}</span>
                  <span className={cx("flex-1 font-serif text-[15px]", p === latest ? "text-maroon-3" : "text-ivory-2")}>
                    {p.name}
                    {p.modern_name && p.modern_name.toLowerCase() !== p.name.toLowerCase() && <span className="text-ivory-3"> → {p.modern_name}</span>}
                  </span>
                  <span className="readout">{p.lat == null ? "unplaced" : p.confidence}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="readout normal-case">{data.outside_label}</p>
    </div>
  );
}

function PlaceCard({ p, onJump }: { p: Place; onJump: (pos: number) => void }) {
  return (
    <Card>
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-2"><span className="font-serif text-lg text-ivory">{p.name}</span><span className="readout">ch {p.chapter}</span></div>
        <Outside>{p.lat == null ? "couldn't place" : `today: ${[p.modern_name, p.country].filter(Boolean).join(", ")} · ${p.confidence ?? "low"} confidence`}</Outside>
        {p.note && <p className="font-serif text-[14px] text-ivory-2">{p.note}</p>}
        <Quoted evidence={p.evidence} onJump={onJump} />
      </div>
    </Card>
  );
}

/** Fit a cos-latitude corrected view to the mapped places. */
function projector(ps: Place[]) {
  const lats = ps.map((p) => p.lat as number);
  const lons = ps.map((p) => p.lon as number);
  const mid = (a: number[]) => (a.length ? (Math.min(...a) + Math.max(...a)) / 2 : 0);
  const size = (a: number[]) => Math.max(a.length ? Math.max(...a) - Math.min(...a) : 0, 1.5);
  const k = Math.cos((mid(lats) * Math.PI) / 180);
  const scale = Math.min((W - 90) / (size(lons) * k), (H - 60) / size(lats));
  return {
    x: (p: Place) => W / 2 + ((p.lon as number) - mid(lons)) * k * scale,
    y: (p: Place) => H / 2 - ((p.lat as number) - mid(lats)) * scale,
  };
}
