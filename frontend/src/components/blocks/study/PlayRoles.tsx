"use client";

/**
 * P1 Voice per role + read one role yourself. Each role in the scene gets a stable Bulbul voice (cast.py).
 * Pick a role to play: the app voices everyone else and pauses on your lines (in vermilion: yours) until you
 * read them aloud and tap "my line's done".
 */

import { Mic, Play, Square, Theater } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { studyApi, type PlayPage, type Roles } from "@/lib/api-study";
import { Button, cx } from "@/components/ui";
import { Failure, Panel, Thinking, useAsync, type StudyProps } from "./kit";

export function PlayRoles({ bookId, position, chapter, language, page = 0 }: StudyProps & { page?: number }) {
  const roles = useAsync<Roles>();
  const scene = useAsync<PlayPage>();
  const [myRole, setMyRole] = useState<string | null>(null);
  const [at, setAt] = useState(-1);
  const [waiting, setWaiting] = useState(false);
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0);
  const resume = useRef<(() => void) | null>(null);
  const loadRoles = roles.run;

  useEffect(() => {
    void loadRoles(() => studyApi.roles(bookId, chapter, position, language));
  }, [bookId, chapter, position, language, loadRoles]);
  useEffect(() => () => stop(), []);

  function stop() {
    run.current += 1;
    audio.current?.pause();
    resume.current?.();
    setAt(-1);
    setWaiting(false);
  }

  async function start() {
    stop();
    const s = await scene.run(() => studyApi.play(bookId, { chapter, page, reader_position: position, language, my_role: myRole }));
    if (!s) return;
    const mine = ++run.current;
    for (let i = 0; i < s.lines.length; i++) {
      if (run.current !== mine) return;
      const l = s.lines[i];
      setAt(i);
      if (l.mine) {
        setWaiting(true);
        await new Promise<void>((r) => (resume.current = r));
        resume.current = null;
        setWaiting(false);
        continue;
      }
      for (const b64 of l.audios) {
        if (run.current !== mine) return;
        await new Promise<void>((r) => {
          const a = new Audio(`data:audio/wav;base64,${b64}`);
          audio.current = a;
          a.onended = () => r();
          a.onerror = () => r();
          a.play().catch(() => r());
        });
      }
    }
    if (run.current === mine) setAt(-1);
  }

  const r = roles.data;
  const s = scene.data;
  const playing = at >= 0;
  const visible = r?.roles.slice(0, 6) ?? [];
  return (
    <Panel kicker="Voices by role" title={r?.title.replace(/^Part \d+\.\s*/, "") ?? "This scene"} aside={<Theater size={18} className="text-text-3" aria-hidden />}>
      {roles.busy && <Thinking label="Casting the scene" />}
      <Failure error={roles.error} onRetry={roles.retry} />
      {r && !r.is_play && <p className="py-3 text-sm text-text-3">No speaking roles found in this part.</p>}
      {r && r.is_play && (
        <>
          <div className="label mb-2">Read one role yourself (optional)</div>
          <div className="mb-4 flex flex-wrap gap-2">
            <RoleChip on={myRole === null} onClick={() => setMyRole(null)} label="Just listen" />
            {visible.map((x) => (
              <RoleChip key={x.name} on={myRole === x.name} onClick={() => setMyRole(x.name)} label={x.name} sub={`${x.lines} lines`} />
            ))}
          </div>
          <Button variant="primary" onClick={() => (playing ? stop() : void start())} disabled={scene.busy}>
            {playing ? <Square size={13} /> : <Play size={14} />} {playing ? "Stop" : myRole ? `Play it with me as ${myRole}` : "Play the scene"}
          </Button>
        </>
      )}
      {scene.busy && <Thinking label="Voicing the scene" steps={["Giving each role its voice", "Bulbul is recording the lines"]} />}
      <Failure error={scene.error} onRetry={scene.retry} />
      {s && (
        <ol className="mt-5 space-y-2.5">
          {s.lines.map((l, i) => (
            <li
              key={l.position}
              className={cx(
                "rounded-lg px-3 py-2 transition-colors",
                l.stage && "italic",
                i === at && !l.mine && "bg-surface-2",
                l.mine && "border border-[#e4572e]/35",
                i === at && l.mine && "bg-[#e4572e]/[0.07]",
              )}
            >
              {l.role && (
                <div className={cx("label mb-0.5", l.mine && "text-[#e4572e]")}>
                  {l.role}
                  {l.mine ? " · you" : ""}
                </div>
              )}
              <p className={cx("font-serif text-[16px]", l.stage ? "text-text-3" : "text-text")}>{l.text}</p>
              {i === at && l.mine && waiting && (
                <button
                  onClick={() => resume.current?.()}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#e4572e]/60 px-3 py-1 text-xs text-text"
                >
                  <Mic size={12} /> Read it aloud, then tap: my line&apos;s done
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function RoleChip({ on, onClick, label, sub }: { on: boolean; onClick: () => void; label: string; sub?: string }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cx("rounded-full border px-3 py-1 text-sm transition", on ? "border-[#e4572e]/60 text-text" : "border-line text-text-2 hover:border-line-2")}
    >
      {label}
      {sub && <span className="readout ml-1.5 text-text-3">{sub}</span>}
    </button>
  );
}
