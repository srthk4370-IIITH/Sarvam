import { Mic as MicIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { studyApi, type PlayPage, type Roles } from "@/lib/api-study";
import { Button, Empty, Kicker, Loaded, cx, useLoad } from "../kit";
import type { FeatureProps } from "../types";
import { Arrive, Wait, useRun } from "./_shared";

export default function PlayRoles({ bookId, position, chapter, page, language }: FeatureProps) {
  const roles = useLoad<Roles>(() => studyApi.roles(bookId, chapter, position, language), [bookId, chapter, position, language]);
  const scene = useRun<PlayPage>();
  const [myRole, setMyRole] = useState<string | null>(null);
  const [at, setAt] = useState(-1);
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0);
  const resume = useRef<(() => void) | null>(null);
  const cur = useRef<HTMLLIElement>(null);

  function stop() {
    run.current += 1;
    audio.current?.pause();
    resume.current?.();
    setAt(-1);
  }
  useEffect(
    () => () => {
      run.current += 1;
      audio.current?.pause();
      resume.current?.();
    },
    [],
  );
  useEffect(() => {
    cur.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [at]);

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
        await new Promise<void>((r) => (resume.current = r));
        resume.current = null;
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
  const playing = at >= 0;
  const s = scene.data;

  return (
    <div className="space-y-4">
      <Loaded state={roles} label="Casting the scene…">
        {(r) =>
          !r.is_play ? (
            <Empty>No speaking roles in this part yet. They appear when the scene has speakers.</Empty>
          ) : (
            <div className="space-y-3">
              <Kicker>The people in this scene</Kicker>
              <ul className="grid grid-cols-2 gap-2">
                {r.roles.map((x) => (
                  <li key={x.name} className="flex items-center gap-2 rounded-xl border border-line-2 p-2">
                    <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-maroon/20 font-serif text-ivory">{x.name.charAt(0)}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-serif text-ivory">{x.name}</span>
                      <span className="readout text-[9px]">{x.lines} LINES</span>
                    </span>
                  </li>
                ))}
              </ul>
              <Kicker>Read one role yourself (optional)</Kicker>
              <div className="flex flex-wrap gap-1.5">
                {[null, ...r.roles.slice(0, 6)].map((x) => {
                  const name = x?.name ?? null;
                  return (
                    <button key={name ?? "_listen"} onClick={() => { stop(); setMyRole(name); }} aria-pressed={myRole === name} className={cx("rounded-full border px-3 py-1 font-serif text-sm", myRole === name ? "border-maroon-3 bg-maroon/10 text-ivory" : "border-line-2 text-ivory-2 hover:text-ivory")}>
                      {name ?? "Just listen"}
                      {x && <span className="readout ml-1.5 text-[9px]">{x.lines}</span>}
                    </button>
                  );
                })}
              </div>
              <Button tone="wax" disabled={scene.busy} onClick={() => (playing ? stop() : void start())}>
                {playing ? "Stop" : myRole ? `Play it with me as ${myRole}` : "Play the scene"}
              </Button>
            </div>
          )
        }
      </Loaded>
      <Wait state={scene} steps={["Giving each role its voice…", "Bulbul is recording the lines…"]} />
      {s && (
        <ol className="space-y-1.5">
          {s.lines.filter((l) => l.position <= position).map((l, i) => (
            <li key={l.position} ref={i === at ? cur : undefined}>
              <Arrive i={i} className={cx("rounded-lg border px-3 py-2 transition-colors", l.mine ? "border-maroon-3/40" : "border-transparent", i === at && (l.mine ? "bg-maroon/15" : "bg-white/[0.07]"))}>
                {l.role && <div className={cx("readout", l.mine && "text-maroon-3")}>{l.role}{l.mine ? " · you" : ""}</div>}
                <p className={cx("whitespace-pre-line font-serif text-[16px]", l.stage ? "text-ivory-3 italic" : "text-ivory")}>{l.text}</p>
                {i === at && l.mine && (
                  <Button tone="wax" className="mt-2" onClick={() => resume.current?.()}>
                    <MicIcon size={13} /> Read it aloud, then tap: done
                  </Button>
                )}
              </Arrive>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
