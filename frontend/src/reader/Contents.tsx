import { fictionApi } from "@/lib/api-fiction";
import { Loaded, useLoad } from "@/features/kit";
import { Panel } from "@/ui/kit";

type Props = { bookId: string; position: number; chapter: number; onJump: (position: number) => void; onClose: () => void };

/** The chapters reached so far, under the reader's own names where they gave one. */
export function Contents({ open, ...props }: Props & { open: boolean }) {
  return (
    <Panel open={open} onClose={props.onClose} title="Contents" width="min(400px, 100vw)">
      {open && <Rows {...props} />}
    </Panel>
  );
}

function Rows({ bookId, position, chapter, onJump, onClose }: Props) {
  const state = useLoad(() => fictionApi.contents(bookId, position), [bookId, position]);
  return (
    <Loaded state={state} label="opening your contents…">
      {(d) => (
        <ol className="divide-y divide-line">
          {d.chapters
            .filter((r) => r.reached)
            .map((r) => (
              <li key={r.index}>
                <button type="button" aria-current={r.index === chapter} onClick={() => (onJump(r.start), onClose())} className="w-full py-3 text-left">
                  <span className={`block font-serif text-[16px] ${r.index === chapter ? "text-maroon-3" : "text-ivory-2 hover:text-ivory"}`}>{r.yours ?? r.original}</span>
                  {r.yours && <span className="block text-xs text-ivory-3">{r.original}</span>}
                </button>
              </li>
            ))}
        </ol>
      )}
    </Loaded>
  );
}
