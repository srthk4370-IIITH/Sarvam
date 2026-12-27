import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, MailOpen, Mail, MessageCircle, Phone, Pin, Quote, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { errorText, todayApi } from "@/lib/api";
import { feedApi, type FeedItem } from "@/lib/api-feed";
import { ago, type AnyFeedItem, type NewFeedItem } from "@/lib/api-foryou";
import { FavouriteButton } from "@/foryou/FavouriteButton";
import { SocialCard } from "@/foryou/FeedCards";
import { Reels } from "@/foryou/Reels";
import { Sealed } from "@/foryou/Sealed";
import { local } from "@/lib/local";
import { TodayEpisode } from "@/features/you";
import { Cameo } from "@/reader/People";
import { Scramble } from "@/ui/fx";
import { ErrorLine, Ink, cx, spring } from "@/ui/kit";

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

const TABS = [
  { id: "all", label: "For you" },
  { id: "friends", label: "Friends" },
  { id: "reels", label: "Reels" },
] as const;

const SOCIAL = ["friend_progress", "friend_line", "forum_post", "discover_book"];
const KNOWN = [...SOCIAL, "character_post", "quote_of_day", "pin_answered", "pin_waiting", "envelope_sealed", "envelope_opened", "recall", "episode"];
const isSocial = (it: AnyFeedItem): it is NewFeedItem => SOCIAL.includes(it.kind);

/**
 * FY1 For you: what your books and your friends are up to, only as far as you've read. Characters post,
 * pins get answered, friends move on and keep lines, discussions warm up. Anything from further ahead
 * stays under a wax seal.
 */
export function Feed() {
  const nav = useNavigate();
  const [items, setItems] = useState<AnyFeedItem[] | null>(null);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const [tab, setTab] = useState<"all" | "friends">("all");
  const [reels, setReels] = useState(false);
  useEffect(() => {
    setErr("");
    feedApi
      .feed(positions())
      .then((r) => setItems((r.items as AnyFeedItem[]).filter((i) => KNOWN.includes(i.kind))))
      .catch((e) => setErr(errorText(e, "The feed didn't load.")));
  }, [tries]);
  const open = (b: string | null, q = "") => b && nav(`/read/${b}${q}`);
  const shown = tab === "friends" ? items?.filter((i) => i.kind === "friend_progress" || i.kind === "friend_line") : items;

  return (
    <section className="mt-32">
      <div className="readout text-maroon-3">
        <Scramble text="FOR YOU · ONLY AS FAR AS YOU'VE READ" />
      </div>
      <h2 className="chrome chrome-sweep mt-2 font-serif text-5xl leading-none" data-text="Meanwhile, in your books">
        Meanwhile, in your books
      </h2>
      <div role="tablist" className="mt-6 inline-flex gap-1 rounded-full border border-line bg-room-2/60 p-1">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => (t.id === "reels" ? setReels(true) : setTab(t.id))} className={cx("relative rounded-full px-5 py-1.5 text-sm", tab === t.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
            {tab === t.id && <motion.span layoutId="feed-tab" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </div>
      {err && <div className="mt-6"><ErrorLine onRetry={() => setTries((n) => n + 1)}>{err}</ErrorLine></div>}
      {!items && !err && <div className="mt-8"><Ink label="Gathering what happened…" /></div>}
      {shown && shown.length === 0 && (
        <p className="mt-8 font-serif text-xl text-ivory-3 italic">{tab === "friends" ? "Add a friend and what they read and keep arrives here." : "Read a few pages and your books start talking back here."}</p>
      )}
      <div key={tab} className="relative mt-12">
        <motion.div aria-hidden className="absolute top-0 bottom-0 left-[7.5rem] hidden w-px origin-top bg-gradient-to-b from-maroon-3/40 via-line to-transparent md:block" initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 1.6, ease: [0.22, 1, 0.36, 1] }} />
        {shown?.map((it, i) => (
          <motion.div
            key={`${it.kind}:${it.id}`}
            initial={{ opacity: 0, x: 40, filter: "blur(8px)" }}
            whileInView={{ opacity: 1, x: 0, filter: "blur(0px)" }}
            viewport={{ once: true, margin: "-40px" }}
            transition={{ ...spring, delay: (i % 3) * 0.05 }}
            className="relative mb-10 grid gap-3 md:grid-cols-[7.5rem_1fr] md:gap-8"
          >
            {/* the margin: which book, when; a dot on the thread */}
            <div className="readout flex items-center gap-2 text-[9px] md:flex-col md:items-end md:gap-1 md:pt-5 md:text-right">
              <span className="line-clamp-2 text-ivory-3">{(it.book_title ?? ("work" in it ? it.work?.title : undefined))?.toUpperCase()}</span>
              <span>{ago(it.at)}</span>
              <motion.span aria-hidden className="absolute top-6 left-[7.5rem] hidden h-2 w-2 -translate-x-1/2 rounded-full bg-maroon-3 shadow-[0_0_12px_rgba(226,100,120,0.9)] md:block" initial={{ scale: 0 }} whileInView={{ scale: 1 }} viewport={{ once: true }} transition={{ ...spring, delay: 0.2 }} />
            </div>
          <motion.article
            whileHover={{ y: -3 }}
            transition={spring}
            className={cx(
              "rounded-2xl p-6 backdrop-blur-xl",
              it.kind === "character_post" ? "border border-maroon-3/25 bg-[radial-gradient(120%_100%_at_0%_0%,rgba(90,16,30,0.45),rgba(14,5,8,0.85)_65%)]" : it.kind === "quote_of_day" ? "bg-transparent px-0" : "border border-line bg-room-2/50",
            )}
          >
            {isSocial(it) ? (
              <SocialCard it={it} />
            ) : (it as { sealed?: boolean }).sealed ? (
              <Sealed chapter={(it as { chapter?: number }).chapter} />
            ) : (
              <Card it={it} open={open} />
            )}
            {it.kind === "character_post" && (
              <div className="mt-4 flex items-center gap-5 border-t border-line pt-3">
                <FavouriteButton kind="post" refId={it.id} bookId={it.book_id ?? undefined} chapter={it.chapter} text={it.text} title={it.character} />
                <button onClick={() => open(it.book_id, `?talk=${encodeURIComponent(it.character)}`)} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
                  <MessageCircle size={12} /> REPLY
                </button>
                <button onClick={() => open(it.book_id, `?call=${encodeURIComponent(it.character)}`)} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
                  <Phone size={12} /> CALL
                </button>
              </div>
            )}
            {it.kind === "quote_of_day" && it.book_id && (
              <div className="mt-2 flex justify-end">
                <FavouriteButton kind="line" refId={`${it.book_id}:${it.position}`} bookId={it.book_id} chapter={it.chapter} text={it.text} title={it.book_title ?? undefined} />
              </div>
            )}
          </motion.article>
          </motion.div>
        ))}
      </div>
      <AnimatePresence>{reels && <Reels onClose={() => setReels(false)} />}</AnimatePresence>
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
