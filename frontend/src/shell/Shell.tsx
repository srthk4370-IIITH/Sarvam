import { motion } from "motion/react";
import { BookOpen, Coffee, House, Moon, Settings2, Sun, User, Users } from "lucide-react";
import { NowPlayingBar } from "@/player";
import { NotedChip } from "@/memory/NotedChip";
import { StreakChip } from "@/features/you/StreakChip";
import { AccountButton } from "@/social/AccountButton";
import { demoSession } from "@/social/auth";
const Nudges = lazy(() => import("@/moments/NudgePopup").then((m) => ({ default: m.Nudges })));
import { settle } from "@/moments/nudges";
import { newScreen } from "@/moments/stage";
import { NudgeAsk } from "@/features/you/NudgeAsk";
import { UndoBar } from "@/ui/Undo";
import { NoticeBell } from "@/social/NoticeBell";
import { TextedYou } from "@/social/TextedYou";
import { HOME_TOUR, Spotlight, WhatsNew, resetGuidance } from "@/tour/Tour";
import { youApi } from "@/lib/api-you";
import { AnimatePresence } from "motion/react";
import { Panel } from "@/ui/kit";
import { Suspense, createContext, lazy, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { API, api, type BookSummary } from "@/lib/api";
import { local } from "@/lib/local";
import { fresh, swr } from "@/lib/cache";
import { Room } from "@/ui/Room";
import { rememberCategories } from "@/ui/coverEngine";
import { Ribbon } from "@/ui/Ribbon";
import { cx, spring, useNote } from "@/ui/kit";
import { useUnread } from "@/social/common";
import { t, useT } from "@/i18n";
import { useSlow } from "@/ui/Slow";

// opened now and then, or only listening in the background: none of it is needed for the first screen
const Onboarding = lazy(() => import("@/features/you/Onboarding").then((m) => ({ default: m.Onboarding })));
const SettingsSheet = lazy(() => import("@/features/you/SettingsSheet").then((m) => ({ default: m.SettingsSheet })));
const VoiceAgent = lazy(() => import("@/ui/VoiceAgent").then((m) => ({ default: m.VoiceAgent })));

type ShellState = { books: BookSummary[] | null; online: boolean | null; refresh: () => void };
const Ctx = createContext<ShellState>({ books: null, online: null, refresh: () => {} });
export const useShell = () => useContext(Ctx);

const NAV = [
  { to: "/", label: "Today", icon: House },
  { to: "/library", label: "Library", icon: BookOpen },
  { to: "/community", label: "Community", icon: Users },
  { to: "/you", label: "You", icon: User },
];

// The judge demo reads alone: no Community (friends, chats and posts need an account)
const nav = demoSession() ? NAV.filter((n) => n.to !== "/community") : NAV;

// chats and posts are part of Community
const isActive = (to: string, path: string) => (to === "/" ? path === "/" : path.startsWith(to) || (to === "/community" && /^\/(chats|post)\b/.test(path)));

export type Mode = "dark" | "light" | "sepia";
export const MODE_LABEL: Record<Mode, string> = { dark: "Night", light: "Cream page", sepia: "Sepia" };
const NEXT_MODE: Record<Mode, Mode> = { dark: "light", light: "sepia", sepia: "dark" };
export function ModeIcon({ mode, size = 16 }: { mode: Mode; size?: number }) {
  const Icon = mode === "dark" ? Moon : mode === "light" ? Sun : Coffee;
  return <Icon size={size} aria-hidden />;
}
const currentMode = () => (document.documentElement.dataset.mode as Mode | undefined) ?? "dark";

export function useMode() {
  const [mode, setMode] = useState<Mode>(currentMode);
  useEffect(() => {
    const on = () => {
      const next = local.get<Mode>("mode", currentMode());
      document.documentElement.dataset.mode = next;
      setMode(next);
    };
    addEventListener("bb:prefs", on);
    return () => removeEventListener("bb:prefs", on);
  }, []);
  const toggle = useCallback(() => {
    const next = NEXT_MODE[currentMode()];
    document.documentElement.dataset.mode = next;
    local.set("mode", next);
    setMode(next);
    dispatchEvent(new CustomEvent("bb:prefs", { detail: { key: "mode" } }));
  }, []);
  return { mode, toggle };
}

// Any 402 from our API means Sarvam credits are out: say so once, on every screen.
let creditsOut = false;
addEventListener("bb:credits-out", () => (creditsOut = true));
const plainFetch = window.fetch.bind(window);
const apiRoot = new URL(API || "/", location.origin).href;
window.fetch = async (...args) => {
  const res = await plainFetch(...args);
  if (res.status === 402 && res.url.startsWith(apiRoot)) dispatchEvent(new CustomEvent("bb:credits-out"));
  return res;
};

// the browser offers installing early; keep the offer until a reading session is done
type InstallPrompt = Event & { prompt: () => Promise<void> };
let installPrompt: InstallPrompt | null = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e as InstallPrompt;
  dispatchEvent(new Event("bb:installable"));
});

function InstallCard() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const check = () => {
      // a saved place past the first line means a sitting has happened
      if (installPrompt && !local.get("install-asked", false) && local.get("turned-once", false)) {
        local.set("install-asked", true); // offered once, answered or not
        setShow(true);
      }
    };
    check();
    addEventListener("bb:installable", check);
    return () => removeEventListener("bb:installable", check);
  }, []);
  if (!show) return null;
  const done = () => setShow(false);
  return (
    <div role="note" className="fixed inset-x-0 bottom-16 z-40 md:bottom-3 mx-auto flex w-fit max-w-[92vw] flex-wrap items-center gap-3 rounded-2xl border border-line-2 bg-room-2/95 px-4 py-2.5 text-sm text-ivory-2">
      <span>Keep your place one tap away.</span>
      <button onClick={() => { done(); void installPrompt?.prompt(); }} className="rounded-full bg-maroon px-3 py-1 text-ivory">Install the app</button>
      <button onClick={done} className="text-ivory-3 underline">Not now</button>
    </div>
  );
}

/** The daily reminder from Settings, shown while the app is open. */
function useReminder() {
  const note = useNote();
  useEffect(() => {
    const id = setInterval(() => {
      const r = local.get<{ on: boolean; time: string }>("reminder", { on: false, time: "21:00" });
      const now = new Date();
      const day = now.toDateString();
      if (r.on && now.toTimeString().slice(0, 5) === r.time && local.get("reminder-shown", "") !== day) {
        local.set("reminder-shown", day);
        note("Your reading time. The book is where you left it.", "wax");
      }
    }, 20_000);
    return () => clearInterval(id);
  }, [note]);
}

/** Header popovers close on an outside click, Escape and scrolling. */
function useHeader() {
  const header = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    // press the toggle of any popover still open; deferred so one that closed itself isn't reopened
    const dismiss = (target?: Node) =>
      setTimeout(() => {
        header.current?.querySelectorAll<HTMLElement>('[aria-expanded="true"]').forEach((b) => {
          if (!target || !b.parentElement?.contains(target)) b.click();
        });
      });
    const outside = (e: MouseEvent) => dismiss(e.target as Node);
    const scroll = () => {
      setScrolled(scrollY > 4);
      dismiss();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    setScrolled(scrollY > 4);
    addEventListener("scroll", scroll, { passive: true });
    addEventListener("keydown", key);
    addEventListener("mousedown", outside);
    return () => {
      removeEventListener("mousedown", outside);
      removeEventListener("scroll", scroll);
      removeEventListener("keydown", key);
    };
  }, []);
  return { header, scrolled };
}

/** The outside of the book: a quiet top line, the room, and the page below it. */
export function Shell() {
  useT(); // re-render the tabs when the screen language changes
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const { pathname } = useLocation();
  const go = useNavigate();
  const screen = pathname === "/" ? "today" : (["library", "community", "you"] as const).find((s) => pathname === `/${s}`);
  useEffect(() => newScreen(), [pathname]);
  useEffect(() => {
    const met = { "/community": "community", "/chats": "chats", "/you/memory": "memory" }[pathname];
    if (met) settle(met);
  }, [pathname]);
  const { mode, toggle } = useMode();
  const unread = useUnread();
  const { header, scrolled } = useHeader();
  useReminder();
  const slow = useSlow(books === null);
  const [noCredits, setNoCredits] = useState(creditsOut);
  useEffect(() => {
    const on = () => setNoCredits(true);
    addEventListener("bb:credits-out", on);
    return () => removeEventListener("bb:credits-out", on);
  }, []);

  const refresh = useCallback(() => {
    // last visit's shelf at once, then the server's
    swr(
      "books",
      api.books,
      (b) => {
        rememberCategories(b);
        setBooks(b);
      },
      () => {},
    );
    fresh("books", api.books)
      .then(() => setOnline(true))
      .catch(() => {
        setOnline(false);
        setBooks((x) => x ?? []);
      });
  }, []);
  useEffect(refresh, [refresh]);
  // first launch: voice onboarding (PE1); the service worker powers nudges and the commute pack
  const [onboard, setOnboard] = useState(false);
  const [settings, setSettings] = useState(false);
  const calm = !local.get("turned-once", false);
  // the drawer belongs to the screen it was opened on: going back closes it
  useEffect(() => setSettings(false), [pathname]);
  // the same count the Library shows for "Your shelf"
  const own = books?.filter((b) => (b as BookSummary & { mine?: boolean }).mine || local.spot(b.id)).length ?? 0;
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
      <ScrollRestoration />
      <Room />
      <div className="relative flex min-h-dvh flex-col">
        <header ref={header} className={cx("sticky top-0 z-30 flex flex-nowrap items-center justify-between gap-x-2 gap-y-2 border-b px-3 py-2.5 transition-colors sm:px-10 sm:py-4 md:flex-wrap lg:flex-nowrap", scrolled ? "border-line bg-room/85 backdrop-blur-xl" : "border-transparent")}>
          <NavLink to="/" aria-label="The Reading Room, home" className="group flex items-center gap-2.5">
            <motion.span
              className="h-2.5 w-2.5 rounded-full bg-maroon-2 shadow-[0_0_14px_rgba(var(--glow),0.8)]"
              animate={{ scale: [1, 1.18, 1] }}
              transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
            />
            <span className="font-serif text-base tracking-tight whitespace-nowrap text-ivory italic sm:text-xl"><span className="hidden sm:inline">the </span>reading room</span>
          </NavLink>

          <nav aria-label="Main" className="relative order-last mx-auto hidden items-center md:flex gap-1 rounded-full border border-line bg-room-2/60 p-1 backdrop-blur-xl md:order-none">
            {nav.map((n) => {
              const active = isActive(n.to, pathname);
              return (
                <NavLink key={n.to} to={n.to} className={cx("relative rounded-full px-2.5 py-1.5 sm:px-4 text-[13px] font-medium transition-colors", active ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
                  {active && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-white/[0.07] ring-1 ring-white/10" transition={spring} />}
                  <span className="relative">{t(`nav.${n.label.toLowerCase()}`, n.label)}</span>
                  {n.to === "/community" && unread > 0 && (
                    <motion.span key={unread} initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={spring} className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-maroon-2 px-1 text-[9px] font-bold text-ivory" aria-label={`${unread} unread`}>
                      {unread}
                    </motion.span>
                  )}
                </NavLink>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1 sm:gap-4">
            <span className="flex justify-end sm:min-w-[9.5rem]">
              <StreakChip />
            </span>
            <Link to="/library" className="hidden min-w-[8.5rem] items-center gap-2 text-xs text-ivory-3 hover:text-ivory xl:flex">
              <span className={cx("h-1.5 w-1.5 rounded-full", online ? "bg-emerald-400/80" : online === false ? "bg-maroon-3" : "bg-ivory-3")} />
              {online === false ? t("shell.offline", "can't reach the companion") : books ? (own ? t("shell.on_shelf", "{n} on your shelf").replace("{n}", String(own)) : t("shell.in_room", "{n} in the room").replace("{n}", String(books.length))) : slow ? t("shell.thinking", "Still thinking...") : t("shell.waking", "waking")}
            </Link>
            <motion.button whileTap={{ rotate: 90, scale: 0.9 }} onClick={toggle} aria-label={`Theme: ${MODE_LABEL[mode]}. Switch to ${MODE_LABEL[NEXT_MODE[mode]]}`} title={`Theme: ${MODE_LABEL[mode]}`} className="rounded-full p-2 max-sm:hidden text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              <ModeIcon mode={mode} />
            </motion.button>
            <button onClick={() => setSettings(true)} aria-label="Settings" className="rounded-full p-2 text-ivory-3 transition hover:bg-white/5 hover:text-ivory">
              <Settings2 size={16} />
            </button>
            <NoticeBell />
            <AccountButton />
          </div>
        </header>
        {noCredits && (
          <div role="alert" className="mx-3 mb-2 flex items-center gap-3 rounded-xl border border-maroon-3/50 bg-maroon/90 px-4 py-2.5 text-sm text-ivory sm:mx-10">
            <span className="flex-1">Sarvam credits have run out, so AI features are paused. Your books and notes still open.</span>
            <button onClick={() => { creditsOut = false; setNoCredits(false); }} className="underline">Dismiss</button>
          </div>
        )}
        {/* bottom room for the horizon curve and the floating voice button */}
        <main className="relative flex-1 pb-[calc(var(--curve)+4rem)]">
          <Outlet />
        </main>
        {/* phones: the places sit under the thumb, the ribbon marking where you are */}
        <nav data-bottom-bar aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-room/95 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-md md:hidden">
          {nav.map((n) => {
            const active = isActive(n.to, pathname);
            return (
              <NavLink key={n.to} to={n.to} aria-current={active ? "page" : undefined} className={cx("relative flex min-h-12 flex-col items-center justify-center gap-1 text-[12px] font-medium", active ? "text-ivory" : "text-ivory-3")}>
                {/* the ribbon hangs from the bar's top edge over the current tab */}
                {active && (
                  <motion.span layoutId="tab-ribbon" transition={spring} className="absolute -top-1 left-1/2 ml-3 block">
                    <Ribbon className="h-[18px] w-3 text-maroon-3" />
                  </motion.span>
                )}
                <span className="relative grid h-[18px] place-items-center">
                  <n.icon size={18} aria-hidden />
                  {n.to === "/community" && unread > 0 && (
                    <span className="absolute -top-1 left-3 grid h-4 min-w-4 place-items-center rounded-full bg-maroon-2 px-1 text-[9px] font-bold text-ivory" aria-label={`${unread} unread`}>{unread}</span>
                  )}
                </span>
                {t(`nav.${n.label.toLowerCase()}`, n.label)}
              </NavLink>
            );
          })}
        </nav>
        <InstallCard />
        <NowPlayingBar />
        <NotedChip />
        <Panel open={settings} onClose={() => setSettings(false)} kicker="settings · saved on this device and your profile" title="Make it yours" width="min(480px, 100vw)">
          <Suspense fallback={null}>
            <SettingsSheet onClose={() => setSettings(false)} />
          </Suspense>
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
        <Suspense fallback={null}>{!pathname.startsWith("/chats") && <VoiceAgent />}</Suspense>
        {!onboard && !calm && screen && <Suspense fallback={null}><Nudges key={screen} where={screen} onAct={(n) => (n.id === "reels" ? dispatchEvent(new CustomEvent("bb:reels")) : n.href && go(n.href))} /></Suspense>}
        <AnimatePresence>
          {!onboard && !calm && pathname === "/" && <Spotlight id="home" steps={HOME_TOUR} delay={2200} />}
          {!onboard && !calm && <WhatsNew />}
          {!onboard && !calm && <TextedYou />}
          {!onboard && !calm && pathname === "/" && <NudgeAsk />}
          <UndoBar />
          {onboard && (
            <motion.div role="dialog" aria-modal="true" aria-label="Welcome" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] grid place-items-center overflow-y-auto bg-room/95 p-6 backdrop-blur-xl">
              <div className="w-full max-w-xl">
                <Suspense fallback={null}>
                  <Onboarding onDone={() => { local.set("onboarded", true); setOnboard(false); }} />
                </Suspense>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}
