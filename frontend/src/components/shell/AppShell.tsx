"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, Compass, Library, Plus, Search, Sparkles, Type, UserRound } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type BookSummary } from "@/lib/api";
import { worldApi } from "@/lib/api-world";
import { lastSpot, local } from "@/lib/local";
import { PRODUCT_SHORT } from "@/lib/brand";
import { EmberDot, Kbd, Wordmark, cx } from "@/components/ui";
import { CommandBar, useSlashKey, type Command } from "./CommandBar";

type ShellCtx = { books: BookSummary[] | null; refreshBooks: () => void; openCommand: () => void };
const Ctx = createContext<ShellCtx>({ books: null, refreshBooks: () => {}, openCommand: () => {} });
export const useShell = () => useContext(Ctx);

function Clock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    queueMicrotask(() => setNow(new Date()));
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <span className="readout opacity-0">00:00:00</span>;
  return (
    <span className="readout hidden items-baseline gap-2 sm:inline-flex">
      <span className="text-text-3">
        {now.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}
      </span>
      <span className="text-[13px] text-text">{now.toLocaleTimeString("en-IN", { hour12: false })}</span>
    </span>
  );
}

/**
 * The app frame for Today, Library and You: side rail on desktop, bottom tabs on phones,
 * a centred "/" command bar, a live clock and a thin status strip. The Reader is full-screen and
 * lives outside this frame.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [online, setOnline] = useState<boolean | null>(null);
  const [cmd, setCmd] = useState(false);
  const [readerHref, setReaderHref] = useState<string | null>(null);

  const refreshBooks = useCallback(() => {
    api
      .books()
      .then(setBooks)
      .catch(() => setBooks([]));
  }, []);

  useEffect(() => {
    queueMicrotask(refreshBooks);
    const last = lastSpot();
    if (last) queueMicrotask(() => setReaderHref(`/read/${last.bookId}`));
    // large text mode is applied app-wide
    document.documentElement.dataset.largeText = String(local.get<boolean>("largeText", false));
    const ping = () =>
      worldApi
        .health()
        .then(() => setOnline(true))
        .catch(() => setOnline(false));
    ping();
    const t = setInterval(ping, 30000);
    return () => clearInterval(t);
  }, [refreshBooks]);

  const openCommand = useCallback(() => setCmd(true), []);
  useSlashKey(openCommand);

  const readerTarget = readerHref ?? (books?.[0] ? `/read/${books[0].id}` : "/library");
  const tabs = [
    { href: "/", label: "Today", icon: Compass, match: (p: string) => p === "/" },
    { href: "/library", label: "Library", icon: Library, match: (p: string) => p.startsWith("/library") },
    { href: readerTarget, label: "Reader", icon: BookOpen, match: (p: string) => p.startsWith("/read") },
    { href: "/you", label: "You", icon: UserRound, match: (p: string) => p.startsWith("/you") },
  ];

  const commands = useMemo<Command[]>(() => {
    const list: Command[] = [
      { id: "go-today", label: "Today", group: "Go to", icon: <Compass size={15} />, run: () => router.push("/") },
      { id: "go-library", label: "Library", group: "Go to", icon: <Library size={15} />, run: () => router.push("/library") },
      { id: "go-you", label: "You", group: "Go to", icon: <UserRound size={15} />, run: () => router.push("/you") },
      {
        id: "add",
        label: "Add a book",
        group: "Do",
        keywords: "upload import scan pdf epub",
        icon: <Plus size={15} />,
        run: () => router.push("/library?add=1"),
      },
      {
        id: "large",
        label: "Toggle large text",
        group: "Do",
        keywords: "accessibility font size",
        icon: <Type size={15} />,
        run: () => {
          const v = !local.get<boolean>("largeText", false);
          local.set("largeText", v);
          document.documentElement.dataset.largeText = String(v);
        },
      },
    ];
    for (const b of books ?? [])
      list.push({
        id: `book-${b.id}`,
        label: b.title,
        hint: `${b.chapters} chapters`,
        group: "Open a book",
        keywords: `${b.author ?? ""} read open`,
        icon: <BookOpen size={15} />,
        run: () => router.push(`/read/${b.id}`),
      });
    return list;
  }, [books, router]);

  const ctx = useMemo(() => ({ books, refreshBooks, openCommand }), [books, refreshBooks, openCommand]);

  return (
    <Ctx.Provider value={ctx}>
      <div className="texture relative flex min-h-dvh flex-1">
        {/* Side rail (desktop) */}
        <nav
          aria-label="Main"
          className="fixed inset-y-0 left-0 z-40 hidden w-[72px] flex-col items-center border-r border-line bg-ink/70 py-4 backdrop-blur-xl md:flex"
        >
          <Link href="/" aria-label={PRODUCT_SHORT} className="mb-8 grid h-9 w-9 place-items-center rounded-full border border-line-2">
            <EmberDot pulse />
          </Link>
          <ul className="flex flex-1 flex-col gap-1">
            {tabs.map((t) => {
              const on = t.match(path);
              return (
                <li key={t.label}>
                  <Link
                    href={t.href}
                    aria-current={on ? "page" : undefined}
                    className={cx(
                      "group relative flex w-[60px] flex-col items-center gap-1 rounded-xl py-2.5 transition",
                      on ? "text-text" : "text-text-3 hover:text-text-2",
                    )}
                  >
                    {on && <span className="absolute top-1/2 -left-1.5 h-5 w-[2px] -translate-y-1/2 rounded bg-glow shadow-[0_0_8px_var(--glow)]" />}
                    <t.icon size={18} strokeWidth={on ? 2 : 1.6} />
                    <span className="font-mono text-[9px] tracking-[0.12em] uppercase">{t.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <span className="label [writing-mode:vertical-rl] rotate-180 text-[9px]">Built on Sarvam</span>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col md:pl-[72px]">
          {/* Top bar */}
          <header className="fixed top-0 right-0 left-0 z-30 flex h-14 items-center justify-between gap-4 px-4 md:left-[72px] md:px-6">
            <Link href="/" className="shrink-0" aria-label="Today">
              <Wordmark />
            </Link>
            <button
              onClick={openCommand}
              className="glass group hidden h-9 w-[min(440px,40vw)] items-center gap-3 rounded-full px-4 text-left text-sm text-text-3 transition hover:text-text-2 sm:flex"
              aria-label="Open command bar (/)"
            >
              <Search size={14} />
              <span className="flex-1 truncate">Search books, or jump to…</span>
              <Kbd>/</Kbd>
            </button>
            <div className="flex items-center gap-3">
              <Clock />
              <button onClick={openCommand} className="grid h-9 w-9 place-items-center rounded-full text-text-2 sm:hidden" aria-label="Search">
                <Search size={16} />
              </button>
            </div>
          </header>

          <main className="relative flex flex-1 flex-col pt-14 pb-20 md:pb-8">{children}</main>

          {/* Status strip (desktop) */}
          <footer className="fixed right-0 bottom-0 left-[72px] z-30 hidden h-8 items-center justify-between border-t border-line bg-ink/70 px-6 backdrop-blur-xl md:flex">
            <span className="readout flex items-center gap-2 text-text-3">
              <span
                className={cx(
                  "h-1.5 w-1.5 rounded-full",
                  online === null ? "bg-text-3" : online ? "bg-places shadow-[0_0_6px_var(--places)]" : "bg-seal",
                )}
              />
              {online === null ? "connecting" : online ? "companion online" : "server unreachable"}
              {books && <span className="text-text-3">· {books.length} on the shelf</span>}
            </span>
            <span className="readout flex items-center gap-1.5 text-text-3">
              <Sparkles size={11} /> sarvam-105b · bulbul · saaras · vision · translate
            </span>
          </footer>
        </div>

        {/* Bottom tabs (phone) */}
        <nav
          aria-label="Main"
          className="glass fixed inset-x-2 bottom-2 z-40 flex justify-around rounded-2xl py-1.5 md:hidden"
        >
          {tabs.map((t) => {
            const on = t.match(path);
            return (
              <Link
                key={t.label}
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={cx("flex flex-1 flex-col items-center gap-0.5 py-1.5", on ? "text-text" : "text-text-3")}
              >
                <t.icon size={19} strokeWidth={on ? 2 : 1.6} />
                <span className="font-mono text-[9px] tracking-[0.12em] uppercase">{t.label}</span>
                {on && <span className="mt-0.5 h-[2px] w-4 rounded bg-glow" />}
              </Link>
            );
          })}
        </nav>

        <CommandBar open={cmd} onClose={() => setCmd(false)} commands={commands} placeholder="Search books, or jump to…" />
      </div>
    </Ctx.Provider>
  );
}
