import { motion } from "motion/react";
import { BookOpen, Moon, Settings2, Sun } from "lucide-react";
import { Onboarding, SettingsSheet, StreakChip } from "@/features/you";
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

type ShellState = { books: BookSummary[] | null; online: boolean | null; refresh: () => void };
const Ctx = createContext<ShellState>({ books: null, online: null, refresh: () => {} });
export const useShell = () => useContext(Ctx);

const NAV = [
  { to: "/", label: "Today" },
  { to: "/library", label: "Library" },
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
  useEffect(() => {
    youApi.profile().then((p) => setOnboard(!p.onboarded && !local.get<boolean>("onboarded", false))).catch(() => {});
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return (
    <Ctx.Provider value={{ books, online, refresh }}>
      <Room />
      <div className="relative flex min-h-dvh flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between px-5 py-4 sm:px-10">
          <NavLink to="/" className="group flex items-center gap-2.5">
            <motion.span
              className="h-2.5 w-2.5 rounded-full bg-maroon-2 shadow-[0_0_14px_rgba(var(--glow),0.8)]"
              animate={{ scale: [1, 1.18, 1] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            />
            <span className="font-serif text-xl tracking-tight text-ivory italic">the reading room</span>
          </NavLink>

          <nav className="relative flex items-center gap-1 rounded-full border border-line bg-room-2/60 p-1 backdrop-blur-xl">
            {NAV.map((n) => {
              const active = n.to === "/" ? pathname === "/" : pathname.startsWith(n.to);
              return (
                <NavLink key={n.to} to={n.to} className={cx("relative rounded-full px-4 py-1.5 text-[13px] font-medium transition-colors", active ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-white/[0.07] ring-1 ring-white/10" transition={spring} />}
                  <span className="relative">{n.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="flex items-center gap-4">
            <StreakChip />
            <span className="hidden items-center gap-2 text-xs text-ivory-3 sm:flex">
              <span className={cx("h-1.5 w-1.5 rounded-full", online ? "bg-emerald-400/80" : online === false ? "bg-maroon-3" : "bg-ivory-3")} />
              {online === false ? "can't reach the companion" : books ? `${books.length} on the shelf` : "waking"}
            </span>
            <motion.button whileTap={{ rotate: 90, scale: 0.9 }} onClick={toggle} aria-label={`Reading mode: ${MODE_LABEL[mode]}. Switch`} title={`${MODE_LABEL[mode]} · tap to switch`} className="rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              <ModeIcon mode={mode} />
            </motion.button>
            <button onClick={() => setSettings(true)} aria-label="Settings" className="rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              <Settings2 size={16} />
            </button>
          </div>
        </header>
        <main className="relative flex-1">
          <Outlet />
        </main>
        <Panel open={settings} onClose={() => setSettings(false)} kicker="settings · saved on this device and your profile" title="Make it yours" width="min(480px, 100vw)">
          <SettingsSheet onClose={() => setSettings(false)} />
        </Panel>
        <VoiceAgent />
        <AnimatePresence>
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
