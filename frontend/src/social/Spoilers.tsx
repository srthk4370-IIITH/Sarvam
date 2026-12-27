import { ShieldCheck, ShieldOff } from "lucide-react";
import { useState } from "react";
import { social, type Spoilers } from "@/lib/api-social";
import { Button, Ink, Panel } from "@/ui/kit";
import { Confirm, Oops, useAct, useBooks, useFetch, workIdFor } from "./common";

type WorkName = { work_id: string; title: string };

/** The global off switch, and "I've read this, show everything" for each book given (or on your shelf). */
export function SpoilerSettings({ work }: { work?: WorkName }) {
  const data = useFetch(() => social.spoilers(), []);
  const books = useBooks();
  const act = useAct();
  const [confirmAll, setConfirmAll] = useState(false);
  const s = data.data;
  const set = (patch: Partial<Spoilers>) =>
    act(async () => {
      data.setData(await social.setSpoilers(patch));
      dispatchEvent(new Event("bb:spoilers"));
    });
  if (data.error) return <Oops error={data.error} onRetry={data.reload} />;
  if (!s) return <Ink />;
  const works = work ? [work] : [...new Map(books.map((b) => [workIdFor(b), { work_id: workIdFor(b), title: b.title }])).values()];
  return (
    <div className="space-y-3">
      <Toggle label="Spoiler protection" hint={s.global_off ? "Off. You see everything, from every chapter." : "On. Talk from further ahead stays sealed."} on={!s.global_off} onChange={(on) => (on ? void set({ global_off: false }) : setConfirmAll(true))} />
      {!s.global_off &&
        works.map((w) => (
          <Toggle
            key={w.work_id}
            label={work ? "I've read this, show everything" : w.title}
            hint={work ? w.title : s.works_off.includes(w.work_id) ? "Read it. Everything shows." : "Sealed past your chapter."}
            on={s.works_off.includes(w.work_id)}
            onChange={(on) => void set({ works_off: on ? [...s.works_off, w.work_id] : s.works_off.filter((x) => x !== w.work_id) })}
          />
        ))}
      <Confirm
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        title="Turn spoiler protection off?"
        body="Posts, messages and lines from any chapter of any book will show, endings included."
        yes="Turn it off"
        onYes={() => void set({ global_off: true })}
      />
    </div>
  );
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex w-full items-center gap-3 text-left">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm text-ivory">{label}</span>
        <span className="block text-xs text-ivory-3">{hint}</span>
      </span>
      <span className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 ${on ? "justify-end bg-maroon" : "justify-start bg-white/10"}`}>
        <span className="h-4 w-4 rounded-full bg-ivory" />
      </span>
    </button>
  );
}

export function SpoilerButton({ work }: { work?: WorkName }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} aria-label="Spoiler settings">
        {work ? <ShieldCheck size={14} /> : <ShieldOff size={14} />} Spoilers
      </Button>
      <Panel open={open} onClose={() => setOpen(false)} kicker="community" title="Spoiler wall">
        {open && <SpoilerSettings work={work} />}
      </Panel>
    </>
  );
}
