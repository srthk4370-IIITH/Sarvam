import { motion } from "motion/react";
import { BookOpen, Moon, Settings2, Sun } from "lucide-react";
import { Onboarding, SettingsSheet, StreakChip } from "@/features/you";
import { AccountButton } from "@/social/AccountButton";
import { HOME_TOUR, Spotlight, WhatsNew, resetGuidance } from "@/tour/Tour";
import { youApi } from "@/lib/api-you";
import { AnimatePresence } from "motion/react";
import { Panel } from "@/ui/kit";
import { VoiceAgent } from "@/ui/VoiceAgent";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { api, type BookSummary } from "@/lib/api";
import { local } from "@/lib/local";
import { Room } from "@/ui/Room";
import { cx, spring } from "@/ui/kit";
import { useUnread } from "@/social/common";
import { Ribbon } from "@/ui/Ribbon";

type ShellState = { books: BookSummary[] | null; online: boolean | null; refresh: () => void };
const Ctx = createContext<ShellState>({ books: null, online: null, refresh: () => {} });
export const useShell = () => useContext(Ctx);

const NAV = [
  { to: "/", label: "Today" },
  { to: "/library", label: "Library" },
  { to: "/community", label: "Community" },
  { to: "/chats", label: "Chats" },
  { to: "/you", label: "You" },
];

export type Mode = "dark" | "light" | "sepia";
const MODES: Mode[] = ["dark", "light", "sepia"];
export const MODE_LABEL: Record<Mode, string> = { dark: "Night", light: "Paper", sepia: "Sepia" };

/** Night → Paper → Sepia (Living Book pass): the three ways people read. Remembered per device. */
export function useMode() {
  const [mode, setMode] = useState<Mode>(() => (document.documentElement.dataset.mode as Mode) ?? "dark");
  const toggle = useCallback(() => {
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    document.documentElement.dataset.mode = next;
    local.set("mode", next);
    setMode(next);
  }, [mode]);
  return { mode, toggle };
}

/** The icon for the mode you'd switch to next. */
export function ModeIcon({ mode, size = 16 }: { mode: Mode; size?: number }) {
  return mode === "dark" ? <Sun size={size} /> : mode === "light" ? <BookOpen size={size} /> : <Moon size={size} />;
}

/** The outside of the book: a quiet top line, the room, and the page below it. */
export function Shell() {
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const { pathname } = useLocation();
  const { mode, toggle } = useMode();
  const unread = useUnread();

  const refresh = useCallback(() => {
    api
      .books()
      .then((b) => {
        setBooks(b);
        setOnline(true);
      })
      .catch(() => {
        setOnline(false);
        setBooks((x) => x ?? []);
      });
  }, []);
  useEffect(refresh, [refresh]);
  // first launch: voice onboarding (PE1); the service worker powers nudges and the commute pack
  const [onboard, setOnboard] = useState(false);
  const [settings, setSettings] = useState(false);
  // the voice agent can open settings from any screen
  useEffect(() => {
    const on = (e: Event) => {
      const s = (e as CustomEvent<{ tool: string }>).detail;
      if (s.tool === "open_settings") {
        e.preventDefault();
        setSettings(true);
      }
    };
    addEventListener("bb:agent-step", on);
    return () => removeEventListener("bb:agent-step", on);
  }, []);
  // and links like /you#reads-you open it at a section
  useEffect(() => {
    const on = (e: Event) => {
      local.set("settingsSection", (e as CustomEvent<{ section?: string }>).detail?.section ?? null);
      setSettings(true);
    };
    addEventListener("bb:open-settings", on);
    return () => removeEventListener("bb:open-settings", on);
  }, []);
  useEffect(() => {
    youApi.profile().then((p) => setOnboard(!p.onboarded && !local.get<boolean>("onboarded", false))).catch(() => {});
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return (
    <Ctx.Provider value={{ books, online, refresh }}>
      <Room />
      <div className="relative flex min-h-dvh flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-y-2 px-3 py-4 sm:px-10 lg:flex-nowrap">
          <NavLink to="/" className="group flex items-center gap-2.5">
            <motion.span
              className="h-2.5 w-2.5 rounded-full bg-maroon-2 shadow-[0_0_14px_rgba(var(--glow),0.8)]"
              animate={{ scale: [1, 1.18, 1] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            />
            <span className="hidden font-serif text-xl tracking-tight whitespace-nowrap text-ivory italic sm:inline">the reading room</span>
          </NavLink>

          <nav className="relative order-last mx-auto hidden items-center md:flex gap-1 rounded-full border border-line bg-room-2/60 p-1 backdrop-blur-xl md:order-none">
            {NAV.map((n) => {
              const active = n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
              return (
                <NavLink key={n.to} to={n.to} className={cx("relative rounded-full px-2.5 py-1.5 sm:px-4 text-[13px] font-medium transition-colors", active ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-white/[0.07] ring-1 ring-white/10" transition={spring} />}
                  <span className="relative">{n.label}</span>
                  {n.to === "/chats" && unread > 0 && (
                    <motion.span key={unread} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={spring} className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-maroon-2 px-1 text-[9px] font-bold text-ivory" aria-label={`${unread} unread`}>
                      {unread}
                    </motion.span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-4">
            <StreakChip />
            <span className="hidden items-center gap-2 text-xs text-ivory-3 xl:flex">
              <span className={cx("h-1.5 w-1.5 rounded-full", online ? "bg-emerald-400/80" : online === false ? "bg-maroon-3" : "bg-ivory-3")} />
              {online === false ? "can't reach the companion" : books ? `${books.length} on the shelf` : "waking"}
            </span>
            <motion.button whileTap={{ rotate: 90, scale: 0.9 }} onClick={toggle} aria-label={`Reading mode: ${MODE_LABEL[mode]}. Switch`} title={`${MODE_LABEL[mode]} · tap to switch`} className="rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              <ModeIcon mode={mode} />
            </motion.button>
            <button onClick={() => setSettings(true)} aria-label="Settings" className="rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              <Settings2 size={16} />
            </button>
            <AccountButton />
          </div>
        </header>
        <main className="mb-tabbar relative flex-1">
          <Outlet />
        </main>
        {/* phones: the five places sit under the thumb, like every app people keep */}
        <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-room/95 pt-1.5 backdrop-blur-md md:hidden">
          {NAV.map((n) => {
            const active = n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
            return (
              <NavLink key={n.to} to={n.to} aria-current={active ? "page" : undefined} className={cx("relative flex min-w-0 flex-col items-center gap-1 py-1.5 text-[10.5px] tracking-[-0.01em] transition-colors", active ? "text-ivory" : "text-ivory-3")}>
                <span className="relative grid h-[18px] place-items-center">
                  {active ? (
                    <motion.span layoutId="tab-ribbon" transition={spring} className="block">
                      <Ribbon className="h-[18px] w-3 text-maroon-3" />
                    </motion.span>
                  ) : (
                    <span className="mt-2 block h-1 w-1 rounded-full bg-ivory-3/50" />
                  )}
                  {n.to === "/chats" && unread > 0 && (
                    <span className="absolute -top-1 left-3 grid h-4 min-w-4 place-items-center rounded-full bg-maroon-2 px-1 text-[9px] font-bold text-ivory" aria-label={`${unread} unread`}>
                      {unread}
                    </span>
                  )}
                </span>
                {n.label}
              </NavLink>
            );
          })}
        </nav>
        <Panel open={settings} onClose={() => setSettings(false)} kicker="settings · saved on this device and your profile" title="Make it yours" width="min(480px, 100vw)">
          <SettingsSheet onClose={() => setSettings(false)} />
          <button
            onClick={() => {
              resetGuidance();
              setSettings(false);
              location.assign("/");
            }}
            className="mt-6 w-full rounded-full border border-line-2 py-2.5 text-sm text-ivory-2 hover:border-maroon-3 hover:text-ivory"
          >
            Show me around again
          </button>
        </Panel>
        {/* the chat composer sits where the voice button floats */}
        {!pathname.startsWith("/chats") && <VoiceAgent className="right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] md:right-6 md:bottom-6" />}
        <AnimatePresence>
          {!onboard && pathname === "/" && <Spotlight id="home" steps={HOME_TOUR} delay={2200} />}
          {!onboard && <WhatsNew />}
          {onboard && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-room/95 p-6 backdrop-blur-xl">
              <div className="w-full max-w-xl">
                <Onboarding onDone={() => { local.set("onboarded", true); setOnboard(false); }} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
