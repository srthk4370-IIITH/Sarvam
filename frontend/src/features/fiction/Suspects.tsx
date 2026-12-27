import { motion } from "motion/react";
import { History } from "lucide-react";
import { useState } from "react";
import { errorText } from "@/lib/api";
import { fictionApi, type Replay } from "@/lib/api-fiction";
import { Ticks } from "@/ui/fx";
import { Block, Button, Empty, ErrorLine, Ink, Loaded, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { lastName } from "./shared";

/** M2: how much you suspect each person you've met, and the replay of how that moved. */
export default function Suspects({ bookId, position }: FeatureProps) {
  const state = useLoad(() => fictionApi.suspects(bookId, position), [bookId, position]);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [replaying, setReplaying] = useState(false);
  const [all, setAll] = useState(false);
  const [err, setErr] = useState("");

  async function save(name: string, value: number) {
    setErr("");
    try {
      await fictionApi.setSuspicion(bookId, name, value, position);
    } catch (e) {
      setErr(errorText(e));
    }
  }
  async function run() {
    setReplaying(true);
    setErr("");
    try {
      setReplay(await fictionApi.replay(bookId, position));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setReplaying(false);
    }
  }

  return (
    <Loaded state={state} label="lining up everyone you've met…">
      {({ suspects }) => {
        // order fixed by name so a row does not jump while you drag it
        const top = new Set([...suspects].sort((a, b) => b.suspicion - a.suspicion).slice(0, 8).map((s) => s.name));
        const shown = all ? suspects : suspects.filter((s) => top.has(s.name));
        const lead = Math.max(0, ...suspects.map((s) => s.suspicion));
        return (
          <Block
            kicker="SUSPECT BOARD"
            title="Who do you suspect?"
            aside={
              <Button onClick={() => void run()} disabled={replaying}>
                <History size={14} /> Replay
              </Button>
            }
          >
            {err && <ErrorLine>{err}</ErrorLine>}
            {replaying && <Ink label="running your hunches back…" />}
            {replay && <ReplayChart replay={replay} position={position} />}
            {!suspects.length && <Empty>People appear here as you meet them. Then slide your suspicion up or down.</Empty>}
            <ul className="grid gap-2 sm:grid-cols-2">
              {shown.map((s, i) => (
                <motion.li
                  key={s.name}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i, 10) * 0.04 }}
                  className={`rounded-xl border px-3 py-2.5 ${lead > 0 && s.suspicion === lead ? "border-maroon-3/60 bg-maroon/15" : "border-line-2"}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-serif text-lg text-ivory">{s.name}</span>
                    <span className={`font-mono text-lg tabular-nums ${s.suspicion > 0 ? "text-maroon-3" : "text-ivory-3"}`}>{Math.round(s.suspicion * 100)}</span>
                  </div>
                  <p className="line-clamp-2 text-xs text-ivory-3">{s.about}</p>
                  <Ticks value={s.suspicion} count={32} className="my-1.5" />
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={s.suspicion}
                    aria-label={`Suspicion of ${s.name}`}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      state.setData({ suspects: suspects.map((x) => (x.name === s.name ? { ...x, suspicion: v } : x)) });
                    }}
                    onPointerUp={(e) => void save(s.name, Number(e.currentTarget.value))}
                    onKeyUp={(e) => void save(s.name, Number(e.currentTarget.value))}
                    className="w-full accent-[var(--maroon-3)]"
                  />
                </motion.li>
              ))}
            </ul>
            {suspects.length > 8 && (
              <button onClick={() => setAll((v) => !v)} className="readout hover:text-ivory">
                {all ? "SHOW FEWER" : `SHOW ALL ${suspects.length}`}
              </button>
            )}
          </Block>
        );
      }}
    </Loaded>
  );
}

function ReplayChart({ replay, position }: { replay: Replay; position: number }) {
  if (!replay.tracks.length) return <Empty>Move a slider as you read; the replay draws how your hunch changed.</Empty>;
  const x = (p: number) => 10 + (p / Math.max(position, 1)) * 300;
  const y = (v: number) => 150 - v * 130;
  return (
    <div className="rounded-xl border border-line bg-room-2 p-3">
      {replay.reveal && (
        <p className="mb-2 font-serif text-[15px] text-ivory">
          <span className="readout">THE REVEAL · CH {replay.reveal.chapter} </span>
          {replay.reveal.outcome}
        </p>
      )}
      <svg viewBox="0 0 380 160" className="w-full" role="img" aria-label="How your suspicion changed">
        {[0, 0.5, 1].map((v) => (
          <line key={v} x1={10} x2={310} y1={y(v)} y2={y(v)} className="stroke-ivory-3/20" />
        ))}
        {replay.tracks.map((t, n) => {
          const pts = [...t.history.map((h) => [x(h.position), y(h.value)]), [x(position), y(t.final)]];
          const d = pts.map(([px, py], i) => `${i ? "L" : "M"} ${px} ${py}`).join(" ");
          const line = t.is_culprit ? "stroke-ivory" : "stroke-maroon-3";
          const ink = t.is_culprit ? "fill-ivory" : "fill-maroon-3";
          return (
            <g key={t.name} opacity={replay.culprit && !t.is_culprit ? 0.55 : 1}>
              <motion.path d={d} fill="none" className={line} strokeWidth={t.is_culprit ? 2.5 : 1.2} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, delay: n * 0.15 }} />
              {t.history.map((h, i) => (
                <circle key={i} cx={x(h.position)} cy={y(h.value)} r={2.4} className={ink}>
                  {h.note && <title>{h.note}</title>}
                </circle>
              ))}
              <text x={x(position) + 6} y={y(t.final) + 3} className={`${ink} font-mono text-[9px]`}>
                {lastName(t.name)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
