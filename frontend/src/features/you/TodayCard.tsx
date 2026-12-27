import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Pause, Play } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api, errorText, todayApi, type TodayEpisode as Episode, type TodayItem } from "@/lib/api";
import { local } from "@/lib/local";
import { VoiceQueue } from "@/lib/sound";
import { Mic } from "@/reader/Mic";
import { Button, Card, Empty, ErrorLine, Field, Ink, Kicker, cx, spring } from "../kit";
import { readingLanguage, useBooks } from "./common";

// Episode and queue share one fetch: the queue is the episode's memory items.
type State = { episode: Episode | null; loading: boolean; error: string; done: string[] };
let store: State = { episode: null, loading: false, error: "", done: [] };
const listeners = new Set<() => void>();
function set(p: Partial<State>) {
  store = { ...store, ...p };
  listeners.forEach((l) => l());
}
const useStore = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => store,
  );

async function load(): Promise<Episode | null> {
  if (store.episode || store.loading) return store.episode;
  set({ loading: true, error: "" });
  try {
    const books = await api.books();
    const reading = books.flatMap((b) => {
      const s = local.spot(b.id);
      return s ? [{ book_id: b.id, position: s.position }] : [];
    });
    if (!reading.length) throw new Error("Read a few pages first; then there is something to bring back.");
    const episode = await todayApi.episode(reading, readingLanguage());
    set({ episode, loading: false });
    return episode;
  } catch (e) {
    set({ error: errorText(e), loading: false });
    return null;
  }
}

const voice = new VoiceQueue();

/** G1: a short audio episode across your books. Plays only when tapped. */
export function TodayEpisode() {
  const { episode, loading, error } = useStore();
  const [playing, setPlaying] = useState(false);
  const [script, setScript] = useState(false);
  useEffect(() => {
    voice.subscribe(setPlaying);
    return () => voice.stop();
  }, []);
  async function play() {
    if (playing) return voice.stop();
    const ep = await load();
    if (ep?.audios.length) voice.play(ep.audios);
  }
  return (
    <section aria-label="Today's episode" className="space-y-3 rounded-2xl border border-line-2 bg-white/[0.02] p-4">
      <div className="flex items-center gap-4">
        <motion.button whileTap={{ scale: 0.92 }} disabled={loading} onClick={() => void play()} aria-label={playing ? "Stop today's episode" : "Play today's episode"} className={cx("relative grid h-12 w-12 shrink-0 place-items-center rounded-full", playing ? "bg-maroon text-ivory" : "border border-line-2 text-ivory")}>
          {playing && <motion.span className="absolute inset-0 rounded-full border border-maroon-3" animate={{ scale: [1, 1.6], opacity: [0.6, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />}
          {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </motion.button>
        <div>
          <h3 className="font-serif text-xl text-ivory">Today's episode</h3>
          <p className="text-xs text-ivory-3">Where you left off, and one thing to remember.</p>
        </div>
      </div>
      {loading && <Ink label="recording today's episode…" />}
      {error && <ErrorLine onRetry={() => void play()}>{error}</ErrorLine>}
      {episode?.script && (
        <>
          <button aria-expanded={script} onClick={() => setScript(!script)} className="readout inline-flex items-center gap-1 hover:text-ivory">READ ALONG <ChevronDown size={11} /></button>
          <AnimatePresence initial={false}>
            {script && (
              <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden font-serif text-[16px] leading-relaxed text-ivory-2">
                {episode.script}
              </motion.p>
            )}
          </AnimatePresence>
        </>
      )}
    </section>
  );
}

function Recall({ item, title, i }: { item: TodayItem; title: string; i: number }) {
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; feedback: string; next_in_days: number } | null>(null);
  const [error, setError] = useState("");
  async function send(text = answer) {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      setResult(await todayApi.answer(item.book_id, item.id, text.trim()));
      set({ done: [...store.done, item.id] });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card i={i} tone={result ? "yours" : undefined}>
      <Kicker>{`${title ? `${title} · ` : ""}chapter ${item.chapter + 1}`}</Kicker>
      <p className="mt-1 mb-2 font-serif text-lg text-ivory">{item.question}</p>
      {result ? (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          <p className="text-sm text-maroon-3">{answer}</p>
          <p className="mt-1 font-serif text-ivory-2">{result.feedback}</p>
          <p className="readout mt-1">BACK IN {result.next_in_days} {result.next_in_days === 1 ? "DAY" : "DAYS"}</p>
        </motion.div>
      ) : (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <Mic language={readingLanguage()} onText={(t) => { setAnswer(t); void send(t); }} onError={setError} />
          <div className="flex-1"><Field value={answer} onChange={setAnswer} placeholder="From memory" /></div>
          <Button type="submit" disabled={!answer.trim() || busy}>{busy ? "…" : "Check"}</Button>
        </form>
      )}
      {error && <ErrorLine>{error}</ErrorLine>}
    </Card>
  );
}

/** G2: one queue of spaced memory items from all books. */
export function TodayQueue() {
  const { episode, loading, error, done } = useStore();
  const books = useBooks();
  return (
    <section aria-label="Today's memory queue" className="space-y-3">
      <Kicker>{episode ? `To remember · ${done.length} of ${episode.items.length}` : "To remember"}</Kicker>
      {!episode && !loading && <Button onClick={() => void load()}>Bring back what's due</Button>}
      {loading && <Ink label="gathering what's due…" />}
      {error && <ErrorLine onRetry={() => void load()}>{error}</ErrorLine>}
      {episode?.items.map((it, i) => <Recall key={it.id} item={it} i={i} title={books.find((b) => b.id === it.book_id)?.title ?? ""} />)}
      {episode && !episode.items.length && <Empty>Nothing is due today. What you read comes back here in a few days.</Empty>}
    </section>
  );
}

export function TodayPanel() {
  return (
    <div className="space-y-6">
      <TodayEpisode />
      <TodayQueue />
    </div>
  );
}
