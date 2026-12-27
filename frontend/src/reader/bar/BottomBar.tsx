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
}) {
  const [more, setMore] = useState(false);
  const extras = (
    <>
      <Item big={big} label="Tools" icon={<Shapes size={big ? 26 : 19} />} onClick={onTools} active={toolsOpen} />
      <Item big={big} label="Aa" name="Aa: text and theme" icon={<Type size={big ? 26 : 19} />} onClick={onAa} active={aaOpen} />
      {brain}
    </>
  );
  return (
    <nav data-bottom-bar aria-label="Reader controls" className="fixed inset-x-0 bottom-0 z-40 flex justify-center border-t border-line-2 bg-room-2/95 px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-xl sm:bottom-3 sm:mx-auto sm:w-fit sm:rounded-2xl sm:border sm:px-3">
      <Item big={big} label="Previous page" hide icon={<ChevronLeft size={big ? 28 : 20} />} onClick={onBack} disabled={!canBack} />
      <Item big={big} label={preparing ? "Preparing" : listening ? "Pause" : "Listen"} icon={listening ? <Pause size={big ? 26 : 19} /> : <Headphones size={big ? 26 : 19} />} onClick={onListen} active={listening} disabled={preparing} />
      <Item big={big} label="Ask" icon={<MessageCircleQuestion size={big ? 26 : 19} />} onClick={onAsk} />
      {big ? <Item big label="More" icon={<Ellipsis size={26} />} onClick={() => setMore((m) => !m)} active={more} /> : extras}
      {big && more && <div className="absolute inset-x-0 bottom-full flex items-center justify-center gap-1 border-t border-line-2 bg-room-2 p-1 sm:mb-1 sm:rounded-2xl sm:border">{extras}</div>}
      <Item big={big} label="Next page" hide icon={<ChevronRight size={big ? 28 : 20} />} onClick={onNext} disabled={!canNext} />
    </nav>
  );
}

function Item({ label, name, icon, onClick, disabled, active, hide, big }: { label: string; name?: string; icon: ReactNode; onClick: () => void; disabled?: boolean; active?: boolean; hide?: boolean; big?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={name ?? label}
      aria-pressed={active}
      className={cx("flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-[11px] sm:flex-none sm:px-4", big ? "min-h-16 min-w-14" : "min-h-12 min-w-11", active ? "text-maroon-3" : "text-ivory-2 hover:bg-white/[0.06] hover:text-ivory", disabled && "opacity-30")}
    >
      {icon}
      {!hide && <span>{label}</span>}
    </button>
  );
}
