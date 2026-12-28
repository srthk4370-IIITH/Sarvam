/** Without an account: three books, what is locked, and the one sheet that says so.
 *  If it needs saving, it is out; the server refuses the same things (reader_model.demo_allowed). */
import { Lock } from "lucide-react";
import { useEffect, useState } from "react";
import { demoSession, endDemo, startDemo } from "@/social/auth";
import { Button, ErrorLine, Ink, Panel } from "@/ui/kit";
import { Cover } from "@/ui/Cover";

/** The tools that need nothing saved. */
export const DEMO_TOOLS = new Set(["translation", "background", "old_words"]);

export type Locked = { title: string; line: string; sample?: boolean };

export const LOCKS = {
  talk: { title: "Talk to someone", line: "Speak with a character who knows only what you've read.", sample: true },
  predict: { title: "Make a prediction", line: "Seal a guess that opens when the story gets there." },
  keep: { title: "Keep", line: "Keep lines and words, and have them come back to you." },
  note: { title: "Voice note", line: "Speak a note that waits at this line." },
  send: { title: "Send", line: "Send this line to a friend." },
  comment: { title: "Comment", line: "Talk about this passage with other readers." },
  lost: { title: "Mark your place", line: "Mark what lost you, and the book watches for when it clears up." },
  pin: { title: "Pin a question", line: "Pin a question; the book tells you when it answers." },
  settings: { title: "Settings", line: "Choose who reads to you, and how." },
  upload: { title: "Add a book", line: "Read your own PDFs and EPUBs here." },
  foryou: { title: "For you", line: "Lines and people picked from your own reading." },
  community: { title: "Community and chats", line: "Read along with friends and other readers." },
  shelf: { title: "Your shelf", line: "Keep your books, your place and your reading streak." },
} satisfies Record<string, Locked>;

export const lock = (what: Locked) => void dispatchEvent(new CustomEvent("bb:lock", { detail: what }));

/** A written example, not a live reply. Every quote is from the public-domain text of chapter 1. */
const SAMPLE: { you: string; reply: string; quote: string }[] = [
  {
    you: "Why won't you just say you'll call on Mr. Bingley?",
    reply: "And lose the pleasure of hearing your mother tell me why I must? I am in no hurry.",
    quote: "You want to tell me, and I have no objection to hearing it.",
  },
  {
    you: "Do you have a favourite among your daughters?",
    reply: "I will not pretend they are all alike to me. Lizzy keeps me company in my head.",
    quote: "Lizzy has something more of quickness than her sisters.",
  },
  {
    you: "Mrs. Bennet says you have no compassion on her nerves.",
    reply: "A grave charge, and quite unfair. Few things in this house have had more of my attention.",
    quote: "You mistake me, my dear. I have a high respect for your nerves. They are my old friends.",
  },
];

export function LockSheet() {
  const [what, setWhat] = useState<Locked | null>(null);
  const [sample, setSample] = useState(false);
  useEffect(() => {
    const on = (e: Event) => (setSample(false), setWhat((e as CustomEvent<Locked>).detail));
    addEventListener("bb:lock", on);
    return () => removeEventListener("bb:lock", on);
  }, []);
  return (
    <Panel open={!!what} onClose={() => setWhat(null)} title={what?.title} width="min(400px, 100vw)">
      {what && (
        <div className="space-y-5">
          <p className="font-serif text-[17px] text-ivory-2">{what.line}</p>
          <Button tone="wax" onClick={endDemo} className="w-full">
            Sign in
          </Button>
          {what.sample && !sample && (
            <Button tone="ghost" onClick={() => setSample(true)} className="w-full">
              See a sample chat
            </Button>
          )}
          {what.sample && sample && (
            <section aria-label="Sample chat" className="space-y-4 border-t border-line pt-4">
              <div className="kicker">Sample chat · Mr. Bennet · chapter 1</div>
              {SAMPLE.map((s) => (
                <div key={s.you} className="space-y-2">
                  <p className="ml-8 rounded-2xl bg-white/[0.05] px-3 py-2 text-[14px] text-ivory">{s.you}</p>
                  <div className="mr-8 space-y-1">
                    <p className="font-serif text-[15px] text-ivory-2">{s.reply}</p>
                    <p className="border-l border-maroon-3/50 pl-2 font-serif text-[13px] text-ivory-3 italic">From the book: “{s.quote}”</p>
                  </div>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
    </Panel>
  );
}

const BOOKS = [
  { title: "Pride and Prejudice", author: "Jane Austen", line: "Five sisters, one new neighbour." },
  { title: "The Autobiography of Benjamin Franklin", match: "Autobiography of Benjamin Franklin", author: "Benjamin Franklin", line: "A printer's boy teaches himself." },
  { title: "Gitanjali", author: "Rabindranath Tagore", line: "Songs offered, one at a time." },
];

/** The three covers. Tapping one starts (or continues) without an account and opens it. */
export function TryABook() {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function open(match: string) {
    setBusy(match);
    setError("");
    const r = await startDemo(match);
    if (r.error) (setError(r.error), setBusy(""));
  }
  return (
    <section aria-label="Try a book">
      <h2 className="kicker mb-3 text-center">{demoSession() ? "Pick a book" : "Try a book"}</h2>
      <ul className="grid grid-cols-3 gap-3">
        {BOOKS.map((b) => (
          <li key={b.title}>
            <button type="button" disabled={!!busy} onClick={() => void open(b.match ?? b.title)} className="group flex w-full flex-col items-center gap-2 text-center disabled:opacity-60">
              <Cover title={b.title} author={b.author} small className="aspect-[2/3] w-full max-w-24 transition group-hover:-translate-y-1" />
              <span className="text-xs leading-snug text-ivory-3 group-hover:text-ivory">{busy === (b.match ?? b.title) ? <Ink label="opening…" /> : b.line}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <ErrorLine>{error}</ErrorLine>}
    </section>
  );
}

/** Every page but the reader, without an account. */
export function DemoHome() {
  return (
    <main className="mx-auto min-h-dvh w-full max-w-md space-y-8 px-6 py-14">
      <h1 className="text-center font-serif text-3xl text-ivory italic">The Reading Room</h1>
      <TryABook />
      <ul className="divide-y divide-line border-y border-line">
        {[LOCKS.shelf, LOCKS.upload, LOCKS.foryou, LOCKS.community].map((l) => (
          <li key={l.title}>
            <button type="button" onClick={() => lock(l)} className="flex w-full items-center justify-between py-3 text-left text-[14px] text-ivory-2 hover:text-ivory">
              {l.title}
              <Lock size={13} aria-label="needs an account" className="text-ivory-3" />
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
