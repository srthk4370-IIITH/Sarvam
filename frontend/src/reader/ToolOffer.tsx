import { AnimatePresence, motion } from "motion/react";
import { BellOff, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { API } from "@/lib/api";
import { livingApi } from "@/lib/api-living";
import { byId } from "@/features/registry";
import type { FeatureDef } from "@/features/types";
import { softSpring } from "@/ui/kit";

/**
 * Tools that offer themselves (PRD 7.15 TO1): after a page settles, the server says which one tool (if any)
 * the page calls for. The card waits in the margin; turning the page without opening it counts as letting it
 * pass, which makes offers come less often.
 */

type Offer = { feature: string; title: string; kicker: string; reason: string; text: string | null };
type Shown = { offer: Offer; key: string; position: number };

const SETTLE_MS = 3500;

export function useToolOffer(
  bookId: string,
  page: { chapter: number; page: number } | null,
  position: number,
  /** something else holds the reader's attention: keep the card back */
  busy: boolean,
  open: (tool: { def: FeatureDef; selection?: { text: string; position: number } }) => void,
) {
  const [shown, setShown] = useState<Shown | null>(null);
  const seen = useRef<Shown | null>(null); // the offer the reader has actually had in front of them
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const key = page ? `${bookId}:${page.chapter}:${page.page}` : "";

  const tell = useCallback(
    (type: "offer_open" | "offer_ignore" | "offer_mute", s: Shown) =>
      void livingApi.events(bookId, [{ type, at_position: s.position, data: { feature: s.offer.feature } }]),
    [bookId],
  );

  useEffect(() => {
    if (!page || !position) return;
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = () => {
      // not during the tour, nor while a panel is open: try again shortly
      if ((window as unknown as { __bbTour?: boolean }).__bbTour || busyRef.current) {
        timer = setTimeout(ask, 1500);
        return;
      }
      fetch(`${API}/books/${bookId}/offer?chapter=${page.chapter}&page=${page.page}&position=${position}`)
        .then((r) => {
          if (!r.ok) throw new Error(`offer ${r.status}`);
          return r.json() as Promise<{ offer: Offer | null }>;
        })
        .then(({ offer }) => !off && offer && byId(offer.feature) && setShown({ offer, key, position }))
        // an offer is a bonus: the page is fine without one, and every tool is still on the desk
        .catch((e) => console.warn("No tool offer for this page:", e));
    };
    timer = setTimeout(ask, SETTLE_MS);
    return () => {
      off = true;
      clearTimeout(timer);
    };
    // once per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, !!position]);

  const visible = shown && shown.key === key && !busy ? shown : null;
  useEffect(() => {
    if (visible) seen.current = visible;
  }, [visible]);
  // page turned (or the book closed) with a seen, unopened offer: they let it pass
  useEffect(
    () => () => {
      if (seen.current) tell("offer_ignore", seen.current);
      seen.current = null;
      setShown(null);
    },
    [key, tell],
  );

  const settle = (type: "offer_open" | "offer_ignore" | "offer_mute") => {
    if (!shown) return;
    tell(type, shown);
    seen.current = null;
    setShown(null);
  };

  return {
    offer: visible?.offer ?? null,
    open: () => {
      const def = shown && byId(shown.offer.feature);
      if (!shown || !def) return;
      const text = shown.offer.text;
      open({ def, selection: text ? { text, position: shown.position } : undefined });
      settle("offer_open");
    },
    dismiss: () => settle("offer_ignore"),
    mute: () => settle("offer_mute"),
  };
}

/** Low in the right margin when there is room beside the page, else low in the middle, clear of the dock. */
function place(): React.CSSProperties {
  const a = document.querySelector("article")?.getBoundingClientRect();
  const room = a ? innerWidth - a.right - 96 : 0;
  if (a && room >= 240) return { left: a.right + 28, bottom: 176, width: Math.min(320, room) };
  return { left: "50%", bottom: 108, width: "min(420px, 92vw)", translate: "-50% 0" };
}

export function ToolOfferCard({ tool }: { tool: ReturnType<typeof useToolOffer> }) {
  const { offer } = tool;
  const Icon = offer ? byId(offer.feature)?.icon : null;
  return (
    <AnimatePresence>
      {offer && (
        <motion.aside
          key={`${offer.feature}:${offer.reason}`}
          initial={{ opacity: 0, x: 24, filter: "blur(8px)" }}
          animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, x: 16, filter: "blur(6px)" }}
          transition={softSpring}
          style={place()}
          className="fixed z-40 rounded-xl border border-line-2 bg-room-2/95 px-4 py-3 font-sans shadow-[0_30px_80px_-30px_rgba(0,0,0,1)] backdrop-blur-2xl"
          role="status"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="readout flex items-center gap-1.5 text-[10px] tracking-[0.14em] text-maroon-3">
              {Icon && <Icon size={12} />}
              {offer.kicker}
            </span>
            <button onClick={tool.dismiss} aria-label="Not now" className="rounded-full p-1 text-ivory-3 hover:text-ivory">
              <X size={13} />
            </button>
          </div>
          <p className="mt-1 font-serif text-[17px] leading-snug text-ivory">{offer.reason}</p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button onClick={tool.open} className="rounded-full bg-maroon px-3.5 py-1.5 text-xs font-medium text-ivory hover:bg-maroon-2">
              Open {offer.title}
            </button>
            <button onClick={tool.mute} title={`Stop offering ${offer.title} for this book`} className="readout flex items-center gap-1 text-[10px] hover:text-ivory">
              <BellOff size={11} /> NOT FOR THIS BOOK
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
