import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, MailOpen, Mail, MessageCircle, Phone, Pin, Play, Quote, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { swr } from "@/lib/cache";
import { Link, useNavigate } from "react-router";
import { errorText, todayApi } from "@/lib/api";
import { feedApi, type FeedItem } from "@/lib/api-feed";
import { ago, type AnyFeedItem, type NewFeedItem } from "@/lib/api-foryou";
import { FavouriteButton } from "@/foryou/FavouriteButton";
import { SocialCard } from "@/foryou/FeedCards";
import { Reels } from "@/foryou/Reels";
import { settle } from "@/moments/nudges";
import { Sealed } from "@/foryou/Sealed";
import { t, useT } from "@/i18n";
import { local } from "@/lib/local";
import { TodayEpisode } from "@/features/you";
import { Cameo } from "@/reader/People";
import { Skel } from "@/brain/Skel";
import { Cover } from "@/ui/Cover";
import { Scramble } from "@/ui/fx";
import { Button, ErrorLine, cx, spring } from "@/ui/kit";
import { demoSession } from "@/social/auth";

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
] as const;

const SOCIAL = ["friend_progress", "friend_line", "forum_post", "discover_book"];
const KNOWN = [...SOCIAL, "character_post", "quote_of_day", "pin_answered", "pin_waiting", "envelope_sealed", "envelope_opened", "recall", "episode"];
// only real posts carry a time: suggestions and book quotes weren't "posted"
const TIMED = ["character_post", "forum_post", "friend_progress", "friend_line"];
const isSocial = (it: AnyFeedItem): it is NewFeedItem => SOCIAL.includes(it.kind);

/**
 * FY1 For you: what your books and your friends are up to, only as far as you've read. Characters post,
 * pins get answered, friends move on and keep lines, discussions warm up. Anything from further ahead
 * stays under a wax seal.
 */
export function Feed() {
  useT();
  const nav = useNavigate();
  const [items, setItems] = useState<AnyFeedItem[] | null>(null);
  const [err, setErr] = useState("");
  const [tries, setTries] = useState(0);
  const [tab, setTab] = useState<"all" | "friends">("all");
  const [reels, setReels] = useState(false);
  useEffect(() => {
    const on = () => setReels(true);
    addEventListener("bb:reels", on);
    return () => removeEventListener("bb:reels", on);
  }, []);
  useEffect(() => {
    setErr("");
    const at = positions();
    return swr(
      "for-you",
      () => feedApi.feed(at),
      (r) => setItems((r.items as AnyFeedItem[]).filter((i) => KNOWN.includes(i.kind))),
      (e) => setErr(errorText(e, t("feed.failed", "The feed didn't load."))),
    );
  }, [tries]);
  const open = (b: string | null, q = "") => b && nav(`/read/${b}${q}`);
  const [started] = useState(() => Object.keys(positions()));
  const shown = tab === "friends" ? items?.filter((i) => i.kind === "friend_progress" || i.kind === "friend_line") : items;

  return (
    <section className="mt-6">
      <div className="flex items-center justify-between gap-4">
        <div className="readout min-w-0 text-maroon-3">
          <Scramble text={t("feed.kicker", "FOR YOU · ONLY AS FAR AS YOU'VE READ")} />
        </div>
        {!demoSession() && (
          <Button onClick={() => (settle("reels"), setReels(true))}>
            <Play size={13} /> {t("feed.tab.reels", "Reels")}
          </Button>
        )}
      </div>
      <h2 className="chrome chrome-sweep mt-2 font-serif text-5xl leading-none" data-text={started.length ? t("feed.meanwhile", "Meanwhile, in your books") : t("feed.popular", "Popular in the room")}>
        {started.length ? t("feed.meanwhile", "Meanwhile, in your books") : t("feed.popular", "Popular in the room")}
      </h2>
      {items && items.length > 0 && <Stories items={items.filter((i) => "book_id" in i && started.includes(i.book_id as string))} onOpen={(key) => document.querySelector(`[data-ring="${CSS.escape(key)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" })} />}
      <div role="tablist" className="mt-6 inline-flex gap-1 rounded-full border border-line bg-room-2/60 p-1">
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)} className={cx("relative rounded-full px-5 py-1.5 text-sm", tab === x.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
            {tab === x.id && <motion.span layoutId="feed-tab" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
            <span className="relative">{t(`feed.tab.${x.id}`, x.label)}</span>
          </button>
        ))}
      </div>
      {err && <div className="mt-6"><ErrorLine onRetry={() => setTries((n) => n + 1)}>{err}</ErrorLine></div>}
      {!items && !err && <Skel lines={5} className="mt-8 max-w-xl" />}
      {shown && shown.length === 0 && (
        <p className="mt-8 font-serif text-xl text-ivory-3 italic">{tab === "friends" ? t("feed.no_friends", "Add a friend and what they read and keep arrives here.") : t("feed.empty", "Read a few pages and your books start talking back here.")}</p>
      )}
      {tab === "friends" && shown && shown.length === 0 && (
        <Link to="/chats?tab=friends" className="mt-4 inline-block rounded-full bg-maroon px-5 py-2 text-sm text-ivory hover:bg-maroon-2">{t("feed.invite", "Invite a friend")}</Link>
      )}
      <div key={tab} className="mt-10 max-w-xl space-y-8">
        {shown?.map((it, i) => {
          const title = it.book_title ?? ("work" in it ? it.work?.title : undefined) ?? "";
          const who = it.kind === "character_post" ? it.character : isSocial(it) ? null : title;
          const ring = it.kind === "character_post" ? `c:${it.character}` : `b:${title}`;
          return (
            <motion.article
              key={`${it.kind}:${it.id}`}
              data-ring={ring}
              initial={{ opacity: 0, y: 40, scale: 0.97 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ ...spring, delay: (i % 3) * 0.05 }}
              className={cx(
                "group relative overflow-hidden rounded-3xl border shadow-[0_30px_80px_-40px_rgba(0,0,0,1)]",
                it.kind === "character_post" ? "border-maroon-3/25 bg-[radial-gradient(130%_100%_at_0%_0%,rgba(90,16,30,0.5),rgba(14,5,8,0.92)_60%)]" : it.kind === "quote_of_day" ? "border-maroon-3/20 bg-[linear-gradient(160deg,rgba(70,12,24,0.7),rgba(10,4,6,0.95))]" : "border-line bg-room-2/60",
              )}
            >
              {/* post header: who, from which book, when */}
              {who && (
                <header className="flex items-center gap-3 px-5 pt-5">
                  <span className="rounded-full bg-[conic-gradient(from_180deg,rgb(120,20,40),rgb(226,100,120),rgb(120,20,40))] p-[2px]">
                    <span className="block rounded-full bg-room p-[2px]"><Cameo name={who} size={34} /></span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-ivory">{who}</span>
                    <span className="readout block truncate text-[9px]">{title && who !== title ? `${title.toUpperCase()} · ` : ""}{TIMED.includes(it.kind) ? ago(it.at).toUpperCase() : ""}</span>
                  </span>
                </header>
              )}
              <div className={cx("px-5 pb-5", who ? "pt-3" : "pt-5")}>
                {!who && it.kind !== "discover_book" && <div className="readout mb-3 flex justify-between text-[9px]"><span className="truncate">{title.toUpperCase()}</span><span>{TIMED.includes(it.kind) ? ago(it.at) : ""}</span></div>}
                {isSocial(it) ? (
                  <SocialCard it={it} />
                ) : (it as { sealed?: boolean }).sealed ? (
                  <Sealed chapter={(it as { chapter?: number }).chapter} />
                ) : it.kind === "character_post" ? (
                  <p className="font-serif text-[21px] leading-relaxed text-ivory">{it.text}</p>
                ) : (
                  <Card it={it} open={open} />
                )}
              </div>
              {it.kind === "character_post" && (
                <footer className="flex items-center gap-5 border-t border-white/5 px-5 py-3">
                  <FavouriteButton kind="post" refId={it.id} bookId={it.book_id ?? undefined} chapter={it.chapter} text={it.text} title={it.character} />
                  <button onClick={() => open(it.book_id, `?talk=${encodeURIComponent(it.character)}`)} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
                    <MessageCircle size={13} /> {t("feed.reply", "REPLY")}
                  </button>
                  <button onClick={() => open(it.book_id, `?call=${encodeURIComponent(it.character)}`)} className="readout inline-flex items-center gap-1.5 hover:text-ivory">
                    <Phone size={13} /> {t("feed.call", "CALL")}
                  </button>
                </footer>
              )}
              {it.kind === "quote_of_day" && it.book_id && (
                <footer className="flex justify-end border-t border-white/5 px-5 py-3">
                  <FavouriteButton kind="line" refId={`${it.book_id}:${it.position}`} bookId={it.book_id} chapter={it.chapter} text={it.text} title={it.book_title ?? undefined} />
                </footer>
              )}
            </motion.article>
          );
        })}
      </div>
      <AnimatePresence>{reels && <Reels onClose={() => setReels(false)} />}</AnimatePresence>
    </section>
  );
}

/** Story rings: each book and each character with something new; tap one to go to it below. */
function Stories({ items, onOpen }: { items: AnyFeedItem[]; onOpen: (key: string) => void }) {
  const seen = new Set<string>();
  const rings: { key: string; label: string; sub: string; book?: string | null; character?: string }[] = [];
  for (const it of items) {
    if (it.kind === "character_post" && !seen.has(`c:${it.character}`)) {
      seen.add(`c:${it.character}`);
      rings.push({ key: `c:${it.character}`, label: it.character, sub: it.book_title ?? "", book: it.book_id, character: it.character });
    }
  }
  for (const it of items) {
    const title = it.book_title ?? ("work" in it ? it.work?.title : undefined);
    const b = "book_id" in it ? (it.book_id as string | null) : null;
    if (title && !seen.has(`b:${title}`)) {
      seen.add(`b:${title}`);
      rings.push({ key: `b:${title}`, label: title, sub: "book", book: b });
    }
  }
  if (!rings.length) return null;
  return (
    <div className="-mx-2 mt-8 flex gap-5 overflow-x-auto px-2 pb-2 [scrollbar-width:none]">
      {rings.slice(0, 14).map((r, i) => (
        <motion.button
          key={r.key}
          onClick={() => onOpen(r.key)}
          initial={{ opacity: 0, scale: 0.6, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ ...spring, delay: 0.05 * i }}
          whileHover={{ y: -4 }}
          whileTap={{ scale: 0.92 }}
          className="flex w-[76px] shrink-0 flex-col items-center gap-2"
        >
          <span className="relative grid h-[72px] w-[72px] place-items-center">
            <motion.span aria-hidden className="absolute inset-0 rounded-full bg-[conic-gradient(rgb(120,20,40),rgb(226,100,120),rgb(255,190,170),rgb(226,100,120),rgb(120,20,40))]" animate={{ rotate: 360 }} transition={{ duration: 6 + (i % 3), repeat: Infinity, ease: "linear" }} />
            <span className="relative rounded-full bg-room p-[3px]">
              {r.character ? (
                <Cameo name={r.label} size={60} />
              ) : (
                <span className="block h-[60px] w-[60px] overflow-hidden rounded-full">
                  <Cover bookId={r.book ?? undefined} title={r.label} small className="h-[90px] w-[60px] -translate-y-[12px] scale-125" />
                </span>
              )}
            </span>
          </span>
          <span className="w-full truncate text-center text-[11px] text-ivory-2">{r.label}</span>
        </motion.button>
      ))}
    </div>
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
          <span className="readout mt-3 block text-[9px]">{t("feed.line_read", "A LINE YOU READ")} · CH {it.chapter}{it.chapter_title ? ` · ${it.chapter_title.toUpperCase()}` : ""}</span>
        </button>
      );
    case "pin_answered":
      return (
        <button onClick={() => open(it.book_id, `?at=${it.answer_position}`)} className="group text-left">
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3"><Check size={11} /> {t("feed.answered", "THE BOOK ANSWERED YOU")}</div>
          <p className="mt-2 font-serif text-[18px] text-ivory italic">“{it.question}”</p>
          <span className="mt-2 inline-flex items-center gap-1 text-sm text-maroon-3">{t("feed.see_where", "See where")} <ArrowRight size={13} className="transition-transform group-hover:translate-x-1" /></span>
        </button>
      );
    case "pin_waiting":
      return (
        <div>
          <div className="readout inline-flex items-center gap-1.5"><Pin size={11} /> {t("feed.pinned", "STILL PINNED")}</div>
          <p className="mt-2 font-serif text-[17px] text-ivory-2 italic">“{it.question}”</p>
          <span className="readout mt-2 block text-[9px]">{t("feed.wait", "YOU'LL KNOW WHEN THE BOOK ANSWERS")}</span>
        </div>
      );
    case "envelope_sealed":
      return (
        <div>
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3"><Mail size={11} /> {t("feed.sealed_guess", "A SEALED GUESS")}</div>
          <p className="mt-2 font-serif text-[17px] text-ivory-2">{it.question}</p>
          <p className="mt-1 font-serif text-[17px] text-ivory italic">{t("feed.you_said", "You said:")} “{it.guess}”</p>
        </div>
      );
    case "envelope_opened":
      return (
        <div>
          <div className={cx("readout inline-flex items-center gap-1.5", it.correct ? "text-maroon-3" : "")}><MailOpen size={11} /> {it.correct ? t("feed.called", "YOU CALLED IT") : t("feed.surprised", "THE STORY SURPRISED YOU")} · {Math.round(it.closeness * 100)}% {t("feed.close", "CLOSE")}</div>
          <p className="mt-2 font-serif text-[17px] text-ivory-2">{t("feed.you_guessed", "You guessed")} “{it.guess}”.</p>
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
          <div className="readout inline-flex items-center gap-1.5 text-maroon-3"><Sparkles size={11} /> {t("feed.episode", "TODAY'S EPISODE")}</div>
          <p className="mt-2 font-serif text-xl text-ivory">{t("feed.episode_line", "Yesterday's cliff, one recall, one reveal. Two minutes.")} <span className="text-maroon-3">→</span></p>
        </button>
      );
    default:
      return null;
  }
}

function Recall({ it }: { it: Extract<FeedItem, { kind: "recall" }> }) {
  useT();
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ correct: boolean; feedback: string; next_in_days: number } | null>(null);
  const [err, setErr] = useState("");
  return (
    <div>
      <div className="readout">{t("feed.remember", "WORTH REMEMBERING")} · CH {it.chapter}</div>
      <p className="mt-2 font-serif text-[18px] text-ivory">{it.question}</p>
      <AnimatePresence mode="wait">
        {res ? (
          <motion.p key="r" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cx("mt-3 font-serif text-[16px]", res.correct ? "text-maroon-3" : "text-ivory-2")}>
            {res.feedback} <span className="readout ml-1 text-[9px]">{t("feed.back_in", "BACK IN {n} DAYS").replace("{n}", String(res.next_in_days))}</span>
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
            <input value={a} onChange={(e) => setA(e.target.value)} placeholder={t("feed.from_memory", "From memory…")} className="min-w-0 flex-1 rounded-full border border-line-2 bg-transparent px-4 py-2 text-sm text-ivory placeholder:text-ivory-3 focus:outline-none" />
            <button disabled={busy || !a.trim()} className="rounded-full bg-maroon px-4 text-sm text-ivory disabled:opacity-30">{busy ? "…" : t("feed.check", "Check")}</button>
          </motion.form>
        )}
      </AnimatePresence>
      {err && <ErrorLine>{err}</ErrorLine>}
    </div>
  );
}
