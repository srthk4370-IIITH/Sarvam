import { ChevronLeft, ChevronRight, Ellipsis, Headphones, MessageCircleQuestion, Pause, Shapes, Type } from "lucide-react";
import { useState, type ReactNode } from "react";
import { cx } from "@/ui/kit";

/** The one bar under the page, the same on every device: ◀ · Listen · Ask · Tools · Aa · ▶. */
export function BottomBar({
  onBack,
  onNext,
  canBack,
  canNext,
  listening,
  preparing,
  onListen,
  onAsk,
  onTools,
  onAa,
  toolsOpen,
  aaOpen,
  big,
  brain,
  voiceColor,
  page,
  pages,
}: {
  onBack: () => void;
  onNext: () => void;
  canBack: boolean;
  canNext: boolean;
  listening: boolean;
  preparing: boolean;
  onListen: () => void;
  onAsk: () => void;
  onTools: () => void;
  onAa: () => void;
  toolsOpen: boolean;
  aaOpen: boolean;
  /** kids: larger buttons, and only listen and ask until "More" is tapped */
  big?: boolean;
  /** the Book Brain counter (today-you-brain) */
  brain?: ReactNode;
  /** the colour of whoever is being read right now */
  voiceColor?: string | null;
  /** 1-based page of the chapter */
  page?: number;
  pages?: number;
}) {
  const [more, setMore] = useState(false);
  const extras = (
    <>
      <Item big={big} label="Tools" icon={<Shapes size={big ? 26 : 19} />} onClick={onTools} active={toolsOpen} />
      <Item big={big} label="Aa" name="Aa: text and theme" icon={<Type size={big ? 26 : 19} />} onClick={onAa} active={aaOpen} />
    </>
  );
  return (
    <nav data-bottom-bar aria-label="Reader controls" className="fixed inset-x-0 bottom-0 z-40 flex flex-wrap justify-center border-t border-line-2 bg-room-2/95 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-xl max-sm:pr-14 sm:bottom-3 sm:mx-auto sm:w-[27rem] sm:rounded-2xl sm:border sm:px-3">
      {!!page && !!pages && (
        <>
          {/* how far through the chapter */}
          <span aria-hidden className="absolute inset-x-4 -top-px h-[2px] origin-left bg-maroon-3/80 transition-transform duration-500" style={{ transform: `scaleX(${page / pages})` }} />
        </>
      )}
      <Item big={big} label="Previous page" hide icon={<ChevronLeft size={big ? 28 : 20} />} onClick={onBack} disabled={!canBack} />
      <Item big={big} label={preparing ? "Preparing" : listening ? "Pause" : "Listen"} icon={listening ? <Pause size={big ? 26 : 19} /> : <Headphones size={big ? 26 : 19} />} onClick={onListen} active={listening} disabled={preparing} color={listening ? (voiceColor ?? undefined) : undefined} />
      <Item big={big} label="Ask" icon={<MessageCircleQuestion size={big ? 26 : 19} />} onClick={onAsk} />
      {big ? <Item big label="More" icon={<Ellipsis size={26} />} onClick={() => setMore((m) => !m)} active={more} /> : extras}
      {big && more && <div className="absolute inset-x-0 bottom-full flex items-center justify-center gap-1 border-t border-line-2 bg-room-2 p-1 sm:mb-1 sm:rounded-2xl sm:border">{extras}</div>}
      <Item big={big} label="Next page" hide icon={<ChevronRight size={big ? 28 : 20} />} onClick={onNext} disabled={!canNext} />
      {!!page && !!pages && (
        <div className="flex basis-full flex-wrap items-center justify-center gap-x-3 text-[10px] leading-4 text-ivory-3 tabular-nums">
          <span>page {page} of {pages}</span>
          {/* the Brain count sits in this line, so the buttons never move and it never covers the page */}
          <span className="contents [&>a]:static! [&>a]:m-0! [&>a]:translate-none! [&>a]:border-0! [&>a]:bg-transparent! [&>a]:p-0! [&>a]:before:content-['so_far:']">{brain}</span>
        </div>
      )}
    </nav>
  );
}

function Item({ label, name, icon, onClick, disabled, active, hide, big, color }: { label: string; name?: string; icon: ReactNode; onClick: () => void; disabled?: boolean; active?: boolean; hide?: boolean; big?: boolean; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={name ?? label}
      aria-pressed={active}
      style={color ? { color } : undefined}
      className={cx("flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] sm:px-2", big ? "min-h-16 min-w-14" : "min-h-12 min-w-11", active ? "text-maroon-3" : "text-ivory-2 hover:bg-white/[0.06] hover:text-ivory", disabled && "opacity-30")}
    >
      {icon}
      {!hide && <span>{label}</span>}
    </button>
  );
}
