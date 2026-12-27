import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Heart, MailOpen, Mail, MessageCircle, Phone, Pin, Quote, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { errorText, todayApi } from "@/lib/api";
import { feedApi, type FeedItem } from "@/lib/api-feed";
import { local } from "@/lib/local";
import { TodayEpisode } from "@/features/you";
import { Cameo } from "@/reader/People";
import { Scramble } from "@/ui/fx";
import { ErrorLine, Ink, cx, spring } from "@/ui/kit";

function ago(at: number) {
  const s = Date.now() / 1000 - at;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
}
function positions(): Record<string, number> {
  const out: Record<string, number> = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith("bb:spot:")) continue;
      const s = local.spot(k.slice(8));
      if (s?.position) out[k.slice(8)] = s.position;
    }
  } catch {}
  return out;
}
const clean = (t: string) => t.replace(/_/g, "");

/**
 * FY1 For you: a feed made only from your own books, only as far as you've read them. Characters post
 * about what just happened to them, the book answers your pins, your sealed guesses wait, a line worth
 * keeping, a recall that is due, and today's episode. Nothing here is from a page you haven't reached.
 */
export function Feed() {
  const nav = useNavigate();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [err, setErr] = useState("");
  const [liked, setLiked] = useState<string[]>(() => local.get<string[]>("feedLiked", []));
  useEffect(() => {
    feedApi
      .feed(positions())
      .then((r) => setItems(r.items.filter((i) => i.kind !== "goal" && i.kind !== "streak")))
      .catch((e) => setErr(errorText(e, "The feed didn't load.")));
  }, []);
  const like = (id: string) => {
    const next = liked.includes(id) ? liked.filter((x) => x !== id) : [...liked, id];
    setLiked(next);
    local.set("feedLiked", next);
  };
  const open = (b: string | null, q = "") => b && nav(`/read/${b}${q}`);

  return (
    <section className="mt-16">
      <div className="readout text-maroon-3">
        <Scramble text="FOR YOU · ONLY FROM YOUR BOOKS · ONLY AS FAR AS YOU'VE READ" />
      </div>
      <h2 className="chrome chrome-sweep mt-2 font-serif text-5xl leading-none" data-text="Meanwhile, in your books">
        Meanwhile, in your books
      </h2>
      {err && <div className="mt-6"><ErrorLine>{err}</ErrorLine></div>}
      {!items && !err && <div className="mt-8"><Ink label="Gathering what happened…" /></div>}
      {items && items.length === 0 && <p className="mt-8 font-serif text-xl text-ivory-3 italic">Read a few pages and your books start talking back here.</p>}
      <div className="mt-8 columns-1 gap-5 md:columns-2">
        {items?.map((it, i) => (
          <motion.article
            key={it.id}
            initial={{ opacity: 0, y: 30, rotateX: 12 }}
            whileInView={{ opacity: 1, y: 0, rotateX: 0 }}
            viewport={{ once: true, margin: "-30px" }}
            transition={{ ...spring, delay: (i % 4) * 0.06 }}
            className={cx(
              "mb-5 break-inside-avoid rounded-2xl border p-5 backdrop-blur-xl",
              it.kind === "character_post" ? "border-maroon-3/25 bg-[radial-gradient(120%_100%_at_0%_0%,rgba(var(--glow-deep),0.45),rgba(var(--wash),0.06)_65%)]" : "border-line bg-room-2/70",
            )}
          >
            <div className="readout mb-3 flex items-center justify-between text-[9px]">
              <span className="truncate">{it.book_title?.toUpperCase()}</span>
              <span>{ago(it.at)}</span>
            </div>
            <Card it={it} open={open} />
            {it.kind === "character_post" && (
              <div className="mt-4 flex items-center gap-5 border-t border-line pt-3">
                <button onClick={() => like(it.id)} className={cx("readout inline-flex items-center gap-1.5", liked.includes(it.id) ? "text-maroon-3" : "hover:text-ivory")}>
                  <motion.span animate={liked.includes(it.id) ? { scale: [1, 1.5, 1] } : {}}>
                    <Heart size={12} fill={liked.includes(it.id) ? "currentColor" : "none"} />
                  </motion.span>
                  {liked.includes(it.id) ? "LIKED" : "LIKE"}
                </button>
                <button onClick={() => open(it.book_id, `?talk=${encodeURIComponent(it.character)}`)} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
                  <MessageCircle size={12} /> REPLY
                </button>
                <button onClick={() => open(it.book_id, `?call=${encodeURIComponent(it.character)}`)} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
                  <Phone size={12} /> CALL
                </button>
              </div>
            )}
          </motion.article>
        ))}
      </div>
    </section>
  );
}

function Card({ it, open }: { it: FeedItem; open: (b: string | null, q?: string) => void }) {
  const [ep, setEp] = useState(false);
  switch (it.kind) {
    case "character_post":
      return (
        <div className="flex gap-3">
          <Cameo name={it.character} size={42} />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-serif text-lg text-ivory">{it.character}</span>
              <span className="readout text-[9px]">CH {it.chapter}</span>
            </div>
            <p className="mt-1 font-serif text-[18px] leading-relaxed text-ivory-2">{it.text}</p>
          </div>
        </div>
      );
    case "quote_of_day":
      return (
        <button onClick={() => open(it.book_id, `?at=${it.position}`)} className="text-left">
          <Quote size={18} className="text-maroon-3" />
          <p className="mt-2 font-serif text-[22px] leading-snug text-ivory italic">{clean(it.text)}</p>
          <span className="readout mt-3 block text-[9px]">A LINE YOU READ · CH {it.chapter}{it.chapter_title ? ` · ${it.chapter_title.toUpperCase()}` : ""}</span>
        </button>
      );
    case "pin_answered":
      return (
        <button onClick={() => open(it.book_id, `?at=${it.answer_position}`)} className="group text-left">
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3"><Check size={11} /> THE BOOK ANSWERED YOU</div>
          <p className="mt-2 font-serif text-[18px] text-ivory italic">“{it.question}”</p>
          <span className="mt-2 inline-flex items-center gap-1 text-sm text-maroon-3">See where <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" /></span>
        </button>
      );
    case "pin_waiting":
      return (
        <div>
          <div className="readout inline-flex items-center gap-1.5"><Pin size={11} /> STILL PINNED</div>
          <p className="mt-2 font-serif text-[17px] text-ivory-2 italic">“{it.question}”</p>
          <span className="readout mt-2 block text-[9px]">YOU'LL KNOW WHEN THE BOOK ANSWERS</span>
        </div>
      );
    case "envelope_sealed":
      return (
        <div>
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3"><Mail size={11} /> A SEALED GUESS</div>
          <p className="mt-2 font-serif text-[17px] text-ivory-2">{it.question}</p>
          <p className="mt-1 font-serif text-[17px] text-ivory italic">You said: “{it.guess}”</p>
        </div>
      );
    case "envelope_opened":
      return (
        <div>
          <div className={cx("readout inline-flex items-center gap-1.5", it.correct ? "text-maroon-3" : "")}><MailOpen size={11} /> {it.correct ? "YOU CALLED IT" : "THE STORY SURPRISED YOU"} · {Math.round(it.closeness * 100)}% CLOSE</div>
          <p className="mt-2 font-serif text-[17px] text-ivory-2">You guessed “{it.guess}”.</p>
          <p className="mt-1 font-serif text-[17px] text-ivory">{it.outcome}</p>
        </div>
      );
    case "recall":
      return <Recall it={it} />;
    case "episode":
      return ep || it.available ? (
        <TodayEpisode />
      ) : (
        <button onClick={() => setEp(true)} className="text-left">
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3"><Sparkles size={11} /> TODAY'S EPISODE</div>
          <p className="mt-2 font-serif text-xl text-ivory">Yesterday's cliff, one recall, one reveal. Two minutes. <span className="text-maroon-3">→</span></p>
        </button>
      );
    default:
      return null;
  }
}

function Recall({ it }: { it: Extract<FeedItem, { kind: "recall" }> }) {
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ correct: boolean; feedback: string; next_in_days: number } | null>(null);
  const [err, setErr] = useState("");
  return (
    <div>
      <div className="readout">WORTH REMEMBERING · CH {it.chapter}</div>
      <p className="mt-2 font-serif text-[18px] text-ivory">{it.question}</p>
      <AnimatePresence mode="wait">
        {res ? (
          <motion.p key="r" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx("mt-3 font-serif text-[16px]", res.correct ? "text-maroon-3" : "text-ivory-2")}>
            {res.feedback} <span className="readout ml-1 text-[9px]">BACK IN {res.next_in_days} DAYS</span>
          </motion.p>
        ) : (
          <motion.form
            key="f"
            className="mt-3 flex gap-2"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!a.trim() || !it.book_id) return;
              setBusy(true);
              setErr("");
              try {
                setRes(await todayApi.answer(it.book_id, it.item_id, a));
              } catch (x) {
                setErr(errorText(x));
              } finally {
                setBusy(false);
              }
            }}
          >
            <input value={a} onChange={(e) => setA(e.target.value)} placeholder="From memory…" className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2 text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
            <button disabled={busy || !a.trim()} className="rounded-full bg-maroon px-4 text-sm text-ivory disabled:opacity-30">{busy ? "…" : "Check"}</button>
          </motion.form>
        )}
      </AnimatePresence>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}
