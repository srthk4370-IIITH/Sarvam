import { Lock } from "lucide-react";
import { Suspense, useState } from "react";
import { lock } from "@/auth/demo";
import { demoSession } from "@/social/auth";
import { fictionApi } from "@/lib/api-fiction";
import { byId, named } from "@/features/registry";
import { FeatureSheet } from "@/features/Host";
import type { FeatureDef, FeatureProps } from "@/features/types";
import { Button, cx, Ink } from "@/ui/kit";
import { claimEnvelope, readMomentPrefs, buzz } from "./store";
import { EnvelopeCard } from "./EnvelopeCard";
import { crack } from "@/lib/sound";

type Props = { bookId: string; chapter: number; position: number; genre?: string | null; subgenre?: string | null; onNext: () => void; onStop: () => void };

/** Tools this kind of chapter end offers. Mystery tools only for mysteries. */
function toolsFor(genre?: string | null, subgenre?: string | null): string[] {
  if (subgenre === "mystery_thriller") return ["suspects", "clue_board", "fair_play"];
  if (genre === "self_help") return ["takeaways", "my_rulebook"];
  if (genre === "ideas" || genre === "academic" || genre === "life_history") return ["mind_shift_meter", "shaky_map", "argument_map"];
  return [];
}

function envelopeFor(genre?: string | null) {
  if (genre === "children") return { tool: "storyteller", title: "Your turn, storyteller", label: "Tell it", payoff: "tell the chapter your way" };
  if (genre === "fiction" || genre === "poetry_plays" || !genre) return { tool: "book_club", title: "Talk about this chapter?", label: "Join book club", payoff: "what others might argue" };
  return null;
}

/** One optional line: the reader's own name for the chapter, shown in Contents. */
function NameChapter({ bookId, chapter, position }: { bookId: string; chapter: number; position: number }) {
  const [title, setTitle] = useState("");
  const [state, setState] = useState<"" | "busy" | "kept" | "failed">("");
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || state === "busy") return;
    setState("busy");
    try {
      await fictionApi.nameChapter(bookId, chapter, title.trim(), position);
      setState("kept");
    } catch {
      setState("failed");
    }
  }
  return (
    <form onSubmit={(e) => void save(e)} className="mx-auto flex max-w-sm items-center gap-2 border-b border-line-2 focus-within:border-maroon-3/60">
      <input
        aria-label="What would you call this chapter?"
        placeholder="What would you call this chapter?"
        value={title}
        maxLength={80}
        onChange={(e) => (setTitle(e.target.value), setState(""))}
        className="min-w-0 flex-1 bg-transparent py-2 text-center font-serif text-[16px] text-ivory placeholder:text-ivory-3 focus:outline-none"
      />
      {title.trim() && (
        <button type="submit" disabled={state === "busy"} className="px-1 py-2 text-[13px] text-maroon-3 hover:text-ivory">
          {state === "kept" ? "Kept" : state === "failed" ? "Try again" : "Keep"}
        </button>
      )}
    </form>
  );
}

/** The end of a chapter: at most one envelope, then "Stop at the cliff, or one more?" (PRD 6.0). */
export function ChapterEndFlow({ bookId, chapter, position, genre, subgenre, onNext, onStop }: Props) {
  const [tool, setTool] = useState<FeatureDef | null>(null);
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const demo = !!demoSession(); // no account: nothing here that has to be saved
  const prefs = readMomentPrefs();
  const env = envelopeFor(genre);
  const kind = env?.tool ?? "";
  const id = `e:end:${bookId}:${chapter}`;
  const [show] = useState(() => !demo && !!env && prefs.questions && !prefs.never?.includes(kind) && claimEnvelope(bookId, chapter, id));
  const tools = toolsFor(genre, subgenre).map(byId).filter((d): d is FeatureDef => !!d);
  const StudyPack = !demo && genre === "academic" ? byId("formula_sheet")?.component : null;
  const props: FeatureProps = { bookId, book: null, position, chapter, page: 0, language: "en-IN", onJump: () => {}, onClose: () => {} };

  return (
    <div className="my-10 space-y-5 font-sans">
      {show && !done && env && (
        open ? (
          <EnvelopeCard
            m={{ id, type: "envelope", kind, who: "The book", why: "You just finished a chapter.", title: env.title, action: { label: env.label, payoff: env.payoff, tool: env.tool } }}
            bookId={bookId}
            position={position}
            onTool={(t) => setTool(byId(t))}
            onDone={() => setDone(true)}
          />
        ) : (
          <button
            onClick={() => { crack(); buzz(); setOpen(true); }}
            className={cx("mx-auto block rounded-full border border-maroon-3/60 px-4 py-2.5 text-sm text-ivory shadow-[0_0_24px_rgba(226,100,120,0.55)]")}
          >
            I want to ask you something
          </button>
        )
      )}
      {tools.length > 0 && (
        <div className="flex flex-wrap justify-center gap-2">
          {tools.map((d) => (
            <Button key={d.id} tone="ghost" onClick={() => (demo ? lock({ title: d.title, line: d.blurb }) : setTool(d))}>
              <d.icon size={13} /> {d.title}
              {demo && <Lock size={11} aria-label="needs an account" />}
            </Button>
          ))}
        </div>
      )}
      {StudyPack && (
        <Suspense fallback={<Ink label="building your study pack…" />}>
          <StudyPack {...props} />
        </Suspense>
      )}
      {!demo && <NameChapter bookId={bookId} chapter={chapter} position={position} />}
      <div className="text-center">
        <p className="font-serif text-xl text-ivory">Stop at the cliff, or one more?</p>
        <div className="mt-3 flex justify-center gap-2">
          <Button tone="ghost" onClick={() => { if (!demo) void (named("saveCliff") as unknown as ((b: string, p: number) => void) | null)?.(bookId, position); onStop(); }}>Stop here</Button>
          <Button tone="wax" onClick={onNext}>One more</Button>
        </div>
      </div>
      <FeatureSheet def={tool} onClose={() => setTool(null)} props={props} />
    </div>
  );
}
