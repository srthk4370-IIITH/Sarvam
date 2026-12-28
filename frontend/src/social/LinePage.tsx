/** /l/:code, one line someone sent you. Outside sign-in and the app's shell, and light to load. */
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { API, errorText } from "@/lib/api";
import { social, type PublicLineCard } from "@/lib/api-social";
import { Button, Ink } from "@/ui/kit";
import { Cover } from "@/ui/Cover";
import { demoSession, endDemo, initAuth, startDemo } from "./auth";

const signedIn = async () => !demoSession() && !!(await initAuth())?.currentUser;

export default function LinePage({ code }: { code: string }) {
  const [card, setCard] = useState<PublicLineCard | null>(null);
  const [gone, setGone] = useState("");
  const [shown, setShown] = useState(false);
  const [mine, setMine] = useState(false); // signed in: may report
  const [said, setSaid] = useState("");
  const base = `${API}/public/lines/${encodeURIComponent(code)}`;

  useEffect(() => {
    fetch(base)
      .then(async (r) => {
        if (r.ok) setCard((await r.json()) as PublicLineCard);
        else setGone(r.status === 404 ? "This line is no longer here." : "This line couldn't be opened. Try again in a moment.");
      })
      .catch(() => setGone("Can't reach the reading room. Check your connection."));
    void signedIn().then(setMine).catch(() => {});
  }, [base]);

  async function read() {
    setSaid("");
    try {
      const r = await fetch(`${base}/open`);
      if (!r.ok) throw new Error("This book can't be opened from here.");
      const at = (await r.json()) as { book_id: string; position: number; demo: boolean };
      const to = `/read/${encodeURIComponent(at.book_id)}?at=${at.position}`;
      if (await signedIn()) return location.assign(to);
      // the no-account reader opens three books; for any other, signing in comes first and then the page opens
      if (at.demo) return setSaid((await startDemo("", to)).error ?? "");
      if (demoSession()) endDemo();
      location.assign(to);
    } catch (e) {
      setSaid(errorText(e));
    }
  }
  const sendBack = () => (demoSession() ? endDemo() : location.assign("/chats"));
  const covered = !!card?.spoiler && !shown;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center gap-6 px-5 py-12 text-center">
      {!card && !gone && <Ink />}
      {gone && (
        <>
          <h1 className="font-serif text-3xl text-ivory">{gone}</h1>
          <a href="/">
            <Button tone="wax">Open The Reading Room</Button>
          </a>
        </>
      )}
      {card && (
        <>
          <Cover title={card.title} author={card.author || null} className="h-44 w-28" />
          <div>
            <h1 className="font-serif text-xl text-ivory">{card.title}</h1>
            {card.author && <p className="text-sm text-ivory-3">{card.author}</p>}
          </div>
          {covered ? (
            <button type="button" onClick={() => setShown(true)} className="w-full rounded-xl border border-maroon-3/40 bg-maroon/10 px-5 py-6 font-serif text-lg text-ivory">
              From chapter {card.chapter}. Show the line
            </button>
          ) : (
            <blockquote className="font-serif text-2xl leading-snug text-ivory italic">“{card.quote}”</blockquote>
          )}
          <p className="readout text-maroon-3">From {card.from}</p>
          {!covered && card.message && <p className="font-serif text-lg whitespace-pre-wrap text-ivory-2 [overflow-wrap:anywhere]">{card.message}</p>}
          {!covered && card.voice && <Voice url={`${base}/audio`} />}
          <div className="flex w-full flex-col gap-2">
            {card.can_read && (
              <Button tone="wax" onClick={() => void read()}>
                Read from here
              </Button>
            )}
            <Button tone={card.can_read ? "ghost" : "wax"} onClick={sendBack}>
              Send one back
            </Button>
          </div>
          {said && (
            <p role="status" className="text-sm text-maroon-3">
              {said}
            </p>
          )}
          {mine && (
            <button
              type="button"
              onClick={() =>
                void social
                  .reportLink(code)
                  .then(() => setSaid("Reported. Thank you."))
                  .catch((e) => setSaid(errorText(e)))
              }
              className="text-xs text-ivory-3 underline"
            >
              Report
            </button>
          )}
        </>
      )}
    </main>
  );
}

function Voice({ url }: { url: string }) {
  const [on, setOn] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  return (
    <>
      <audio ref={audio} src={url} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} />
      <Button onClick={() => (on ? audio.current?.pause() : void audio.current?.play().catch(() => {}))}>
        {on ? <Pause size={14} /> : <Play size={14} />} {on ? "Pause" : "Play their voice"}
      </Button>
    </>
  );
}
