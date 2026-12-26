"use client";

/**
 * B7 Where it happened (PRD 7.4, P2). Suggested feature id: `where_it_happened`.
 *
 * Places named in the book so far (from the text, each with its line), mapped to present-day
 * names and approximate coordinates (outside the book, model knowledge, with a confidence; doubtful
 * ones drawn dashed and noted). No basemap: a hairline graticule fitted to the places, the route in
 * reading order, and vermilion for the latest place the reader has reached.
 */

import { useMemo, useState } from "react";
import { nfApi, type Place } from "@/lib/api-nonfiction";
import { cx } from "@/components/ui";
import type { NonfictionBlockProps } from "./LifeTimeline";
import { BookBadge, CountUp, Empty, Glass, LoadState, Micro, NF, OutsideBadge, Quote, useJump, useLoad } from "./kit";

const AREA = new Set(["region", "country", "state", "sea", "water", "island"]);
const W = 340;
const H = 250;
const PAD = 26;

export default function WhereItHappened({ bookId, position, onJump }: NonfictionBlockProps) {
  const { data, state, error, reload } = useLoad(() => nfApi.places(bookId, position), [bookId, position]);
  const jump = useJump(bookId, onJump);
  const [sel, setSel] = useState<number | null>(null);

  const mapped = useMemo(() => (data?.places ?? []).filter((p) => typeof p.lat === "number" && typeof p.lon === "number"), [data]);
  const proj = useMemo(() => projector(mapped), [mapped]);
  const route = mapped.filter((p) => !AREA.has(p.kind ?? ""));
  const latest = route[route.length - 1];
  const chosen = data?.places.find((p) => p.order === sel) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Micro>Places · in reading order</Micro>
        <OutsideBadge text="Map outside the book" />
      </div>
      <LoadState
        state={state}
        error={error}
        hasData={!!data}
        onRetry={reload}
        what="Where it happened"
        lines={["Collecting the places named so far…", "Matching old names to today's…", "Marking the ones we're unsure of…"]}
      />
      {data && !data.places.length && <Empty>No places named yet.</Empty>}
      {data && !!data.places.length && (
        <>
          <Glass className="p-2">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Map of places in the book so far">
              {proj.grid.lats.map((g) => (
                <g key={`la${g}`}>
                  <line x1={PAD / 2} x2={W - PAD / 2} y1={proj.y(g)} y2={proj.y(g)} stroke={NF.line} />
                  <text x={4} y={proj.y(g) - 2} fontSize={7} fontFamily="var(--font-mono-face), monospace" fill={NF.text3}>
                    {Math.abs(g)}°{g >= 0 ? "N" : "S"}
                  </text>
                </g>
              ))}
              {proj.grid.lons.map((g) => (
                <g key={`lo${g}`}>
                  <line y1={PAD / 2} y2={H - PAD / 2} x1={proj.x(g)} x2={proj.x(g)} stroke={NF.line} />
                  <text x={proj.x(g) + 2} y={H - 4} fontSize={7} fontFamily="var(--font-mono-face), monospace" fill={NF.text3}>
                    {Math.abs(g)}°{g >= 0 ? "E" : "W"}
                  </text>
                </g>
              ))}
              {mapped.filter((p) => AREA.has(p.kind ?? "")).map((p) => (
                <g key={`a${p.order}`} onClick={() => setSel(p.order)} className="cursor-pointer">
                  <circle cx={proj.x(p.lon!)} cy={proj.y(p.lat!)} r={14} fill="none" stroke={NF.places} strokeOpacity={0.35} strokeDasharray="2 3" />
                  <text x={proj.x(p.lon!)} y={proj.y(p.lat!) + 24} textAnchor="middle" fontSize={7} fontFamily="var(--font-mono-face), monospace" fill={NF.text3}>
                    {p.name.toUpperCase()}
                  </text>
                </g>
              ))}
              {route.length > 1 && (
                <polyline
                  points={route.map((p) => `${proj.x(p.lon!)},${proj.y(p.lat!)}`).join(" ")}
                  fill="none"
                  stroke={NF.places}
                  strokeOpacity={0.45}
                  strokeWidth={1}
                />
              )}
              {route.map((p) => {
                const x = proj.x(p.lon!);
                const y = proj.y(p.lat!);
                const now = p === latest;
                const doubt = p.confidence !== "high";
                return (
                  <g key={p.order} onClick={() => setSel(sel === p.order ? null : p.order)} className="cursor-pointer">
                    <circle cx={x} cy={y} r={9} fill="transparent" />
                    {doubt && <circle cx={x} cy={y} r={6} fill="none" stroke={now ? NF.own : NF.places} strokeDasharray="1.5 2" strokeOpacity={0.8} />}
                    <circle cx={x} cy={y} r={now ? 3.5 : 2.5} fill={now ? NF.own : NF.places} />
                    {(sel === p.order || now) && (
                      <text x={x + 6} y={y - 5} fontSize={8} fontFamily="var(--font-mono-face), monospace" fill={now ? NF.own : NF.text}>
                        {p.modern_name || p.name}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </Glass>
          <div className="flex items-center justify-between font-mono text-[10px] text-text-3">
            <span>
              <CountUp value={data.places.length} /> places · <CountUp value={mapped.length} /> mapped
            </span>
            <span>dashed = unsure</span>
          </div>

          {chosen && <PlaceCard p={chosen} onJump={jump} />}

          <ol className="divide-y divide-white/[0.06]">
            {data.places.map((p) => (
              <li key={p.order}>
                <button onClick={() => setSel(sel === p.order ? null : p.order)} className="flex w-full items-baseline gap-3 py-2 text-left">
                  <span className="w-5 shrink-0 font-mono text-[10px] tabular-nums text-text-3">{p.order + 1}</span>
                  <span className={cx("flex-1 text-[13px]", p === latest ? "text-[#ffb39e]" : "text-text-2")}>
                    {p.name}
                    {p.modern_name && p.modern_name.toLowerCase() !== p.name.toLowerCase() && <span className="text-text-3"> → {p.modern_name}</span>}
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-text-3">
                    {p.lat == null ? "unplaced" : p.confidence}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="text-[11px] leading-snug text-text-3">{data.outside_label}</p>
        </>
      )}
    </div>
  );
}

function PlaceCard({ p, onJump }: { p: Place; onJump: (pos: number) => void }) {
  return (
    <Glass className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-serif text-lg text-text">{p.name}</span>
        <span className="font-mono text-[10px] text-text-3">ch {p.chapter}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <OutsideBadge text={p.lat == null ? "Couldn't place" : `Today: ${[p.modern_name, p.country].filter(Boolean).join(", ")}`} confidence={p.confidence} />
      </div>
      {p.note && <p className="text-xs text-text-3">{p.note}</p>}
      <div className="flex justify-end"><BookBadge /></div>
      <Quote evidence={p.evidence} onJump={onJump} />
    </Glass>
  );
}

/** Fit an equirectangular view (cos-lat corrected) to the places, with a tidy graticule. */
function projector(ps: Place[]) {
  const lats = ps.map((p) => p.lat!);
  const lons = ps.map((p) => p.lon!);
  let [la0, la1] = lats.length ? [Math.min(...lats), Math.max(...lats)] : [0, 10];
  let [lo0, lo1] = lons.length ? [Math.min(...lons), Math.max(...lons)] : [0, 10];
  const minSpan = 1.5;
  if (la1 - la0 < minSpan) [la0, la1] = [(la0 + la1) / 2 - minSpan / 2, (la0 + la1) / 2 + minSpan / 2];
  if (lo1 - lo0 < minSpan) [lo0, lo1] = [(lo0 + lo1) / 2 - minSpan / 2, (lo0 + lo1) / 2 + minSpan / 2];
  const k = Math.cos((((la0 + la1) / 2) * Math.PI) / 180);
  const spanX = (lo1 - lo0) * k;
  const spanY = la1 - la0;
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const ox = (W - spanX * scale) / 2;
  const oy = (H - spanY * scale) / 2;
  const x = (lon: number) => ox + (lon - lo0) * k * scale;
  const y = (lat: number) => oy + (la1 - lat) * scale;
  const step = (span: number) => [1, 2, 5, 10, 15, 20, 30].find((s) => span / s <= 5) ?? 45;
  const sLat = step(spanY);
  const sLon = step(lo1 - lo0);
  const grid = { lats: [] as number[], lons: [] as number[] };
  for (let g = Math.ceil((la0 - spanY) / sLat) * sLat; g <= la1 + spanY; g += sLat) if (y(g) > PAD / 2 && y(g) < H - PAD / 2) grid.lats.push(g);
  for (let g = Math.ceil((lo0 - (lo1 - lo0)) / sLon) * sLon; g <= lo1 + (lo1 - lo0); g += sLon) if (x(g) > PAD / 2 && x(g) < W - PAD / 2) grid.lons.push(g);
  return { x, y, grid };
}
