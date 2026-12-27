import { motion } from "motion/react";
import { Moon, Sun } from "lucide-react";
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

export function useMode() {
  const [mode, setMode] = useState<"dark" | "light">(() => (document.documentElement.dataset.mode as "dark" | "light") ?? "dark");
  const toggle = useCallback(() => {
    const next = mode === "dark" ? "light" : "dark";
    document.documentElement.dataset.mode = next;
    local.set("mode", next);
    setMode(next);
  }, [mode]);
  return { mode, toggle };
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

  return (
    <Ctx.Provider value={{ books, online, refresh }}>
      <Room />
      <div className="relative flex min-h-dvh flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between px-5 py-4 sm:px-10">
          <NavLink to="/" className="group flex items-center gap-2.5">
            <motion.span
              className="h-2.5 w-2.5 rounded-full bg-maroon-2 shadow-[0_0_14px_rgba(212,96,111,0.8)]"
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
            <span className="hidden items-center gap-2 text-xs text-ivory-3 sm:flex">
              <span className={cx("h-1.5 w-1.5 rounded-full", online ? "bg-emerald-400/80" : online === false ? "bg-maroon-3" : "bg-ivory-3")} />
              {online === false ? "can't reach the companion" : books ? `${books.length} on the shelf` : "waking"}
            </span>
            <motion.button whileTap={{ rotate: 90, scale: 0.9 }} onClick={toggle} aria-label={mode === "dark" ? "Light mode" : "Dark mode"} className="rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              {mode === "dark" ? <Sun size={16} /> : <Moon size={16} />}
            </motion.button>
          </div>
        </header>
        <main className="relative flex-1">
          <Outlet />
        </main>
      </div>
    </Ctx.Provider>
  );
}
