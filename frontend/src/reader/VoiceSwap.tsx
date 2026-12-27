import { AnimatePresence, motion } from "motion/react";
import { Play, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { API, errorText } from "@/lib/api";
import { call, guestId, send } from "@/lib/api-you";
import { ErrorLine, cx, spring } from "@/ui/kit";

type VoiceChar = { name: string; voice: string; gender: string; age: string; swapped: boolean; sample_url?: string };
type Voices = { language: string; narrator: string; characters: VoiceChar[]; pool: Record<string, string[]> };

const cache = new Map<string, Promise<Voices>>();
function voices(bookId: string, language: string, position: number, fresh = false): Promise<Voices> {
  const k = `${bookId}:${language}:${position}`;
  if (fresh || !cache.has(k)) cache.set(k, call<Voices>(`/books/${bookId}/voices?language=${language}&position=${position}`));
  return cache.get(k)!;
}
const label = (v: string) => v.split("_")[0].replace(/^\w/, (c) => c.toUpperCase());

let playing: HTMLAudioElement | null = null;
async function sample(voice: string, language: string) {
  playing?.pause();
  const r = await fetch(`${API}/voices/sample?voice=${encodeURIComponent(voice)}&language=${language}`, { headers: { "X-User": guestId() } });
  if (!r.ok) return;
  playing = new Audio(URL.createObjectURL(await r.blob()));
  void playing.play();
}

/** A2: the voice this character speaks in, a sample, and a choice of others of the same kind. */
export function VoiceSwap({ bookId, name, language, position, compact = false }: { bookId: string; name: string; language: string; position: number; compact?: boolean }) {
  const [v, setV] = useState<Voices | null>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    voices(bookId, language, position).then(setV).catch(() => {});
  }, [bookId, language, position]);
  const me = v?.characters.find((c) => c.name === name);
  if (!v || !me) return null;
  const kind = me.age === "child" && v.pool.child?.length ? "child" : me.gender;
  const options = [...(v.pool[kind] ?? []), ...(v.pool[kind === "male" ? "female" : "male"] ?? [])].filter((x, i, a) => a.indexOf(x) === i && x !== v.narrator);
  const pick = async (voice: string | null) => {
    setErr("");
    try {
      const r = await call<Voices>(`/books/${bookId}/voices`, send("POST", { language, character: name, voice }));
      cache.set(`${bookId}:${language}:${position}`, Promise.resolve(r));
      setV(r);
      setOpen(false);
      if (voice) void sample(voice, language);
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <div className={cx(compact ? "" : "mt-3 rounded-xl border border-line p-3")}>
      <div className="flex items-center gap-2">
        {!compact && <span className="readout text-[9px]">VOICE</span>}
        <button onClick={() => void sample(me.voice, language)} className="inline-flex items-center gap-1.5 rounded-full border border-line-2 px-2.5 py-1 text-[13px] text-ivory hover:border-maroon-3" title="Hear a sample">
          <Play size={10} /> {label(me.voice)}
        </button>
        {me.swapped && (
          <button onClick={() => void pick(null)} className="readout inline-flex items-center gap-1 text-[9px] hover:text-ivory" title="Back to the book's choice">
            <RotateCcw size={10} /> RESET
          </button>
        )}
        <button onClick={() => setOpen((o) => !o)} className="readout ml-auto text-[9px] hover:text-ivory">
          {open ? "CLOSE" : "CHANGE VOICE"}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
            <div className="mt-2 flex flex-wrap gap-1.5">
              {options.map((o) => (
                <span key={o} className={cx("inline-flex items-center overflow-hidden rounded-full border text-[12.5px]", o === me.voice ? "border-maroon-3 bg-maroon/20 text-ivory" : "border-line-2 text-ivory-2")}>
                  <button onClick={() => void sample(o, language)} className="px-2 py-1 hover:text-ivory" title="Hear it" aria-label={`Hear ${label(o)}`}>
                    <Play size={9} />
                  </button>
                  <button onClick={() => void pick(o)} className="py-1 pr-2.5 hover:text-ivory">
                    {label(o)}
                  </button>
                </span>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}

/** All the voices of this book, for Settings. Only people you've met. */
export function VoiceList({ bookId, language, position }: { bookId: string; language: string; position: number }) {
  const [v, setV] = useState<Voices | null>(null);
  useEffect(() => {
    voices(bookId, language, position, true).then(setV).catch(() => {});
  }, [bookId, language, position]);
  if (!v?.characters.length) return null;
  return (
    <section className="space-y-2">
      <div className="readout">VOICES IN THIS BOOK · ONLY PEOPLE YOU'VE MET</div>
      {v.characters.map((c) => (
        <div key={c.name} className="flex items-center gap-3 border-b border-line pb-2">
          <span className="w-36 truncate font-serif text-[15px] text-ivory">{c.name}</span>
          <div className="flex-1">
            <VoiceSwap bookId={bookId} name={c.name} language={language} position={position} compact />
          </div>
        </div>
      ))}
    </section>
  );
}
