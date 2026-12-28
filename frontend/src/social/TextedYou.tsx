import { motion } from "motion/react";
import { MessageCircle, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { social, type CharacterChat } from "@/lib/api-social";
import { local } from "@/lib/local";
import { RANK, useScreen, useTimeUp, useTurn } from "@/moments/stage";
import { readMomentPrefs } from "@/moments/store";
import { softSpring } from "@/ui/kit";

const stamp = (c: CharacterChat) => `${c.book_id}:${c.character}:${c.texted_at}`;

/** "Characters text you": says so, once per text, wherever the reader is. Asking for the chats is also what lets a
 * character write (server side), so it looks again a little later for one being written. Off with questions off. */
export function TextedYou() {
  const { pathname } = useLocation();
  const [chat, setChat] = useState<CharacterChat | null>(null);

  useEffect(() => {
    if (pathname.startsWith("/chats")) return setChat(null);
    let live = true;
    const look = () => {
      if (!readMomentPrefs().questions) return;
      social.chats().then(
        (r) => {
          const c = r.characters?.find((x) => x.texted_at && !local.get<string[]>("texts-seen", []).includes(stamp(x)));
          if (live && c) setChat(c);
        },
        () => {}, // a bonus: Chats shows its own errors
      );
    };
    const timers = [setTimeout(look, 1500), setTimeout(look, 20000)];
    return () => {
      live = false;
      timers.forEach(clearTimeout);
    };
  }, [pathname]);

  const screen = useScreen();
  const [aside, setAside] = useState(-1); // the screen it timed out on
  const turn = useTurn("texted", RANK.friend, !!chat && aside !== screen);
  useTimeUp(turn, 20000, () => setAside(screen));
  if (!chat || !turn) return null;
  const seen = () => {
    local.set("texts-seen", [...local.get<string[]>("texts-seen", []), stamp(chat)].slice(-50));
    setChat(null);
  };
  return (
    <motion.aside
      role="status"
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={softSpring}
      className="texted-you fixed top-16 right-3 z-50 flex w-[min(340px,calc(100vw-1.5rem))] items-start gap-2 rounded-xl border border-maroon-3/60 bg-room-2/95 px-3.5 py-2.5 font-sans shadow-[0_0_24px_rgba(226,100,120,0.35)] backdrop-blur-xl"
    >
      <MessageCircle size={14} className="mt-1 shrink-0 text-maroon-3" />
      <Link to={`/chats/${encodeURIComponent(`char~${chat.book_id}~${chat.character}`)}`} onClick={seen} className="min-w-0 flex-1">
        <span className="block font-serif text-[15px] text-ivory">{chat.character} texted you</span>
        <span className="block truncate text-xs text-ivory-3">{chat.messages.at(-1)?.content}</span>
      </Link>
      <button type="button" onClick={seen} aria-label="Dismiss" className="text-ivory-3 hover:text-ivory">
        <X size={12} />
      </button>
    </motion.aside>
  );
}
