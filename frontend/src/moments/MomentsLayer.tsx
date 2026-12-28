import { AnimatePresence, motion } from "motion/react";
import { Mail, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { call } from "@/lib/api-you";
import { livingApi } from "@/lib/api-living";
import { studyApi } from "@/lib/api-study";
import { useRoomFor } from "@/ui/VoiceAgent";
import { local } from "@/lib/local";
import { crack } from "@/lib/sound";
import { byId, named } from "@/features/registry";
import { Button, cx, softSpring } from "@/ui/kit";
import { EnvelopeCard } from "./EnvelopeCard";
import { RANK, useScreen, useTimeUp, useTurn } from "./stage";
import { buzz, claimEnvelope, envelopeSpent, readMomentPrefs, runners, setCurrentChapter, syncMomentPrefs, writeMomentPrefs, type MomentRequest } from "./store";

type PageMoments = { glimpses: MomentRequest[]; envelope: MomentRequest | null; interrupts: MomentRequest[] };

export type MomentsLayerProps = {
  bookId: string;
  chapter: number;
  page: number;
  position: number;
  genre?: string | null;
  subgenre?: string | null;
  /** 0 on the very first page the reader is shown: no envelope there */
  pageIndex: number;
  rightPanelOpen: boolean;
  /** `selection` is the quoted line, for tools that work on a line */
  onOpenTool: (id: string, selection?: { text: string; position: number }) => void;
  onJump: (position: number) => void;
};

/** Glimpses shown on one page, by frequency. "Rarely" also skips two pages in three. */
const PER_PAGE = { rarely: 1, sometimes: 1, often: 3 };
const SHOW_MS = 14000;
const ASK_MS = 20000;

function useWide() {
  const [wide, setWide] = useState(() => innerWidth >= 1024);
  useEffect(() => {
    const m = matchMedia("(min-width: 1024px)");
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/** How much of the bottom Saathi and the buttons above it take, so notes stack over them. */
function useSaathiHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const measure = () => {
      const r = document.querySelector('[aria-label^="Hold to talk to Saathi"]')?.parentElement?.getBoundingClientRect();
      setH(r?.height ? Math.round(innerHeight - r.top) : 0);
    };
    const t = setInterval(measure, 500);
    return () => clearInterval(t);
  }, []);
  return h;
}

/** The single moment queue (PRD 6.0): one thing at a time, in the margin, never over the words. */
export function MomentsLayer(props: MomentsLayerProps) {
  const { bookId, chapter, page, position, pageIndex, rightPanelOpen, onOpenTool } = props;
  const [prefs, setPrefs] = useState(readMomentPrefs);
  const [queue, setQueue] = useState<MomentRequest[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [snoozed, setSnoozed] = useState<Set<string>>(() => new Set()); // timed out on this page
  const screen = useScreen();
  useEffect(() => setSnoozed(new Set()), [screen]);
  const seen = useRef(new Set<string>(local.get<string[]>(`moments-seen:${bookId}`, [])));
  const [wonder, setWonder] = useState(false); // the wonder card is on screen: nothing else talks
  const prevChapter = useRef(chapter);
  const lastKey = `moments-last:${bookId}`;
  const [lastVisit] = useState(() => ({ at: local.get<number>(lastKey, 0), now: Date.now() }));
  const wide = useWide();
  const { lift } = useRoomFor(); // phone: how much the reader bar and now-playing take
  const saathi = useSaathiHeight();
  const nav = useNavigate();

  useEffect(() => {
    const on = () => setPrefs(readMomentPrefs());
    addEventListener("bb:prefs", on);
    void syncMomentPrefs();
    return () => removeEventListener("bb:prefs", on);
  }, []);

  const push = useCallback((items: MomentRequest[]) => {
    // a tool offer for a tool that's left out of this build would open nothing: drop it
    const live = (m: MomentRequest) => {
      const [tag, feature] = m.id.split(":");
      if (tag === "offer" && feature && !byId(feature)) return false;
      return !(m.action?.tool && !byId(m.action.tool));
    };
    setQueue((q) => [...q, ...items.filter((m) => live(m) && !seen.current.has(m.id) && !q.some((x) => x.id === m.id))]);
  }, []);

  useEffect(() => {
    const on = (e: Event) => push([(e as CustomEvent<MomentRequest>).detail]);
    addEventListener("bb:moment", on);
    return () => removeEventListener("bb:moment", on);
  }, [push]);

  useEffect(() => setCurrentChapter(chapter), [chapter]);

  useEffect(() => {
    const on = (e: Event) => setWonder((e as CustomEvent<boolean>).detail);
    addEventListener("bb:wonder", on);
    return () => removeEventListener("bb:wonder", on);
  }, []);

  // a new page: what belonged to the last one leaves; interrupts wait until seen
  useEffect(() => {
    // an unanswered envelope stays for the rest of its chapter
    const same = prevChapter.current === chapter;
    prevChapter.current = chapter;
    setQueue((q) => q.filter((m) => m.type === "interrupt" || (same && m.type === "envelope")));
    if (!same) setOpen(null);
    if (!position) return;
    local.set(lastKey, Date.now());
    // back after a break; past six hours the page shows its own "Previously"
    const away = lastVisit.at ? lastVisit.now - lastVisit.at : 0;
    const recap: MomentRequest[] =
      away > 3600e3 && away < 6 * 3600e3
        ? [{ id: `recap:${bookId}:${lastVisit.at}`, type: "glimpse", kind: "recap", who: "The book", why: "You've been away a while.", title: "Previously in this book", action: { label: "Recap me", payoff: "up to your page", tool: "recap" } }]
        : [];
    let off = false;
    const p = readMomentPrefs();
    const t = setTimeout(() => {
      const query = new URLSearchParams({
        chapter: String(chapter),
        page: String(page),
        position: String(position),
        glimpses: String(p.glimpses),
        // "rarely" also asks in every second chapter only
        questions: String(p.questions && pageIndex > 0 && !envelopeSpent(bookId, chapter) && !(p.frequency === "rarely" && chapter % 2)),
        never: (p.never ?? []).join(","),
      });
      call<PageMoments>(`/books/${bookId}/moments?${query}`)
        .then((r) => !off && push([...r.interrupts, ...(p.glimpses ? recap : []), ...(r.envelope ? [r.envelope] : []), ...r.glimpses.slice(0, p.frequency === "rarely" && pageIndex % 3 ? 0 : PER_PAGE[p.frequency])]))
        // moments are a bonus: the page reads fine without them
        .catch((e) => console.warn("No moments for this page:", e));
    }, 2500);
    return () => {
      off = true;
      clearTimeout(t);
    };
  }, [bookId, chapter, page, position, pageIndex, push, lastKey, lastVisit]);

  const allowed = (m: MomentRequest) => {
    if (m.type === "interrupt") return true;
    if (prefs.never?.includes(m.kind)) return false;
    if (m.type === "glimpse") return prefs.glimpses;
    return prefs.questions && pageIndex > 0 && !rightPanelOpen;
  };
  // the card the reader has open is never pushed aside by a glimpse
  const order = (m: MomentRequest) => (m.id === open ? 0.5 : rank(m));
  const current = queue.filter((m) => allowed(m) && !snoozed.has(m.id) && !(wonder && m.type !== "interrupt")).sort((a, b) => order(a) - order(b)).at(0) ?? null;

  const drop = useCallback(
    (m: MomentRequest, how: "offer_open" | "offer_ignore" = "offer_ignore") => {
      seen.current.add(m.id);
      local.set(`moments-seen:${bookId}`, [...seen.current].slice(-200));
      setQueue((q) => q.filter((x) => x.id !== m.id));
      setOpen(null);
      const [tag, feature] = m.id.split(":");
      if (tag === "offer") void livingApi.events(bookId, [{ type: how, at_position: position, data: { feature } }]);
    },
    [bookId, position],
  );

  // an envelope takes this chapter's one slot the moment it is shown
  const envId = current?.type === "envelope" ? current.id : null;
  const blocked = !!envId && !claimEnvelope(bookId, chapter, envId);
  useEffect(() => {
    if (blocked && current) drop(current);
  }, [blocked, current, drop]);

  // leaving the book: offer a cliff bookmark and a line in the morning
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[aria-label="Back to the library"]');
      if (!a || local.get<string>(`left:${bookId}`, "") === new Date().toDateString()) return;
      e.preventDefault();
      e.stopPropagation();
      setLeaving(a.getAttribute("href"));
    };
    document.addEventListener("click", on, true);
    return () => document.removeEventListener("click", on, true);
  }, [bookId]);

  const leave = (keep: boolean) => {
    local.set(`left:${bookId}`, new Date().toDateString());
    if (keep) {
      void (named("saveCliff") as unknown as ((b: string, p: number) => void) | null)?.(bookId, position);
      // the morning half: the sentence they stopped on, from the book itself, comes back on Today
      studyApi.saveLine(bookId, position, position).catch(() => {});
    }
    nav(leaving ?? "/library");
  };

  const openIt = (m: MomentRequest) => {
    if (m.type === "envelope") {
      crack();
      buzz();
      return setOpen(m.id);
    }
    const run = runners.get(m.id);
    if (run) run();
    else if (m.action?.tool && byId(m.action.tool)) onOpenTool(m.action.tool, m.line ? { text: m.line, position: m.position ?? position } : undefined);
    else if (m.action?.href) nav(m.action.href);
    else if (m.position != null) props.onJump(m.position);
    drop(m, "offer_open");
  };

  // asked before anything offers itself, so the choice never swaps in under a tap on the question pill
  const askFirst = !prefs.firstTipAnswered && pageIndex > 0 && !!current && current.type !== "interrupt";

  const opened = !!current && open === current.id;
  const turn = useTurn("moment", opened ? RANK.held : current?.type === "interrupt" ? RANK.friend : RANK.moment, askFirst || !!current);
  // left unanswered, the first choice keeps the defaults: asking on every page would crowd out everything else
  useTimeUp(turn && askFirst, SHOW_MS, () => writeMomentPrefs({ firstTipAnswered: true }));
  // glimpses go for good; a question or a friend steps aside until the next page
  useTimeUp(turn && !askFirst && !!current && !opened, current?.type === "glimpse" ? SHOW_MS : ASK_MS, () => {
    if (!current) return;
    if (current.type === "glimpse") drop(current);
    else setSnoozed((x) => new Set(x).add(current.id));
  }, current?.id);

  // narrow screens have no margin: the note sits above the bar, and the page gets room to scroll clear of it
  const noteUp = !wide && turn;
  useEffect(() => {
    if (!noteUp) return;
    document.body.style.paddingBottom = "9rem";
    return () => void (document.body.style.paddingBottom = "");
  }, [noteUp]);

  return (
    <>
      <div className={cx("pointer-events-none fixed z-40 flex flex-col items-end gap-2 [&>*]:pointer-events-auto", wide ? "right-2 bottom-40 w-[clamp(140px,calc((100vw-44rem)/2-1rem),300px)]" : "right-3 bottom-24 left-3 items-center")}
        // above the bar, now-playing and Saathi's stack, never on them
        style={{ bottom: Math.max(wide ? 160 : 96, (wide ? 0 : lift) + 12, saathi + 12) }}
      >
        <AnimatePresence mode="wait">
          {!turn ? null : askFirst ? (
            <Note key="first" title="The room can leave notes and ask questions." why="Which would you like?" onClose={() => writeMomentPrefs({ firstTipAnswered: true })}>
              <div className="mt-2 flex flex-wrap gap-2 max-sm:gap-1 max-sm:[&>button]:min-h-10 max-sm:[&>button]:px-3">
                <Button tone="wax" onClick={() => writeMomentPrefs({ firstTipAnswered: true, glimpses: true, questions: true })}>Notes and questions</Button>
                <Button tone="ghost" onClick={() => writeMomentPrefs({ firstTipAnswered: true, glimpses: true, questions: false })}>Notes only</Button>
                <Button tone="quiet" onClick={() => writeMomentPrefs({ firstTipAnswered: true, glimpses: false, questions: false })}>Neither</Button>
              </div>
            </Note>
          ) : current && open === current.id ? (
            <EnvelopeCard key={current.id} m={current} bookId={bookId} position={position} onTool={onOpenTool} onDone={() => drop(current, "offer_open")} />
          ) : current?.type === "envelope" ? (
            <motion.button
              key={current.id}
              data-moment
              onClick={() => openIt(current)}
              initial={{ opacity: 0, x: 40 }}
              animate={{ opacity: 1, x: 0, y: [0, -4, 0] }}
              exit={{ opacity: 0 }}
              transition={{ y: { duration: 3, repeat: Infinity } }}
              className="flex items-center gap-2 rounded-full border border-maroon-3/60 bg-room-2/95 px-4 py-2.5 text-sm text-ivory shadow-[0_0_24px_rgba(226,100,120,0.55)]"
            >
              <Mail size={16} className="text-maroon-3" /> I want to ask you something
            </motion.button>
          ) : current ? (
            <Note key={current.id} title={current.title} why={current.body ?? current.why} onClose={() => drop(current)}>
              {current.line && wide && <p className="mt-1 line-clamp-3 font-serif text-[13px] text-ivory-2 italic">{current.line}</p>}
              <button onClick={() => openIt(current)} className="mt-1.5 max-lg:min-h-10 max-lg:pr-4 text-xs font-medium text-maroon-3 hover:text-ivory">
                {current.action?.label ?? "Show me"}
              </button>
            </Note>
          ) : null}
        </AnimatePresence>
      </div>
      {leaving !== null && (
        <div className="fixed inset-0 z-[70] grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Before you go">
          <div className="w-[min(400px,92vw)] rounded-2xl border border-line-2 bg-room-2 p-5 font-sans">
            <h3 className="font-serif text-2xl text-ivory">Before you go</h3>
            <p className="mt-1 text-sm text-ivory-3">Keep this spot as a cliff bookmark, and the line you stopped on comes back to you in the morning.</p>
            <div className="mt-4 flex gap-2">
              <Button tone="wax" onClick={() => { local.set("reminder", { on: true, time: "08:00" }); dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "reminder" } })); leave(true); }}>Keep it</Button>
              <Button tone="quiet" onClick={() => leave(false)}>Just leave</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const rank = (m: MomentRequest) => (m.type === "interrupt" ? 0 : m.type === "envelope" ? 2 : 1);


function Note({ title, why, onClose, children }: { title: string; why: string; onClose?: () => void; children?: React.ReactNode }) {
  return (
    <motion.aside
      role="status"
      data-moment
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 16 }}
      transition={softSpring}
      className="w-full max-w-[380px] rounded-xl border border-line-2 bg-room-2/95 px-3.5 py-2.5 font-sans shadow-[0_20px_50px_-25px_rgba(0,0,0,1)] backdrop-blur-xl"
    >
      <div className="flex items-start gap-2">
        <Sparkles size={13} className="mt-1 shrink-0 text-maroon-3" />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-[15px] leading-snug text-ivory">{title}</p>
          <p className="text-[11px] text-ivory-3">{why}</p>
          {children}
        </div>
        {onClose && (
          <button onClick={onClose} aria-label="Dismiss" className="text-ivory-3 hover:text-ivory max-lg:-mt-2 max-lg:-mr-2.5 max-lg:grid max-lg:h-10 max-lg:w-10 max-lg:shrink-0 max-lg:place-items-center">
            <X size={12} />
          </button>
        )}
      </div>
    </motion.aside>
  );
}
