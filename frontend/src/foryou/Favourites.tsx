import { Loading } from "@/ui/Slow";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { Favourite, FavKind } from "@/lib/api-foryou";
import { t, useT } from "@/i18n";
import { ErrorLine, cx, spring } from "@/ui/kit";
import { FavouriteButton } from "./FavouriteButton";
import { loadFavourites, useFavourites } from "./favStore";

const TABS: { id: string; label: string; kinds: FavKind[]; empty: string }[] = [
  { id: "lines", label: "Lines", kinds: ["line"], empty: "Tap the heart on a line and it waits here." },
  { id: "pages", label: "Pages", kinds: ["page"], empty: "Keep a whole page and you can walk back to it from here." },
  { id: "posts", label: "Posts", kinds: ["post"], empty: "Heart a post or a theory and it lands here." },
  { id: "talk", label: "Discussions", kinds: ["comment", "message"], empty: "Comments and messages you keep gather here." },
];

/** Where a favourite lives: lines and pages by position (ref ends in it), posts by id. */
function door(f: Favourite): { to: string; label: string } | null {
  if (f.kind === "post" && !f.ref.includes(":") && !f.book_id) return { to: `/post/${f.ref}`, label: "open the discussion" };
  if (!f.book_id) return null;
  const at = f.kind === "line" || f.kind === "page" ? /^(?:.*:)?(\d+)$/.exec(f.ref)?.[1] : undefined;
  if (at) return { to: `/read/${f.book_id}?at=${at}`, label: f.kind === "page" ? "open this page" : "open at this line" };
  return { to: `/read/${f.book_id}`, label: "open the book" };
}

export function Favourites() {
  useT();
  const { items, works, error } = useFavourites();
  const [tab, setTab] = useState("lines");
  const open = TABS.find((x) => x.id === tab)!;
  const mine = items?.filter((f) => open.kinds.includes(f.kind)) ?? [];
  const groups = new Map<string, Favourite[]>();
  for (const f of mine) {
    const k = f.work_id || f.book_id || f.title || "";
    groups.set(k, [...(groups.get(k) ?? []), f]);
  }

  return (
    <section className="mt-14">
      <div className="readout text-maroon-3">{t("fav.kicker", "WHAT YOU KEPT")}</div>
      <h2 className="mt-2 font-serif text-4xl text-ivory">{t("fav.title", "Favourites")}</h2>
      <div role="tablist" className="mt-5 flex flex-wrap gap-1">
        {TABS.map((x) => (
          <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)} className={cx("relative rounded-full px-4 py-1.5 text-sm", tab === x.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
            {tab === x.id && <motion.span layoutId="fav-tab" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
            <span className="relative">
              {t(`fav.tab.${x.id}`, x.label)}
              {items && <span className="ml-1.5 font-mono text-[10px] opacity-60">{items.filter((f) => x.kinds.includes(f.kind)).length}</span>}
            </span>
          </button>
        ))}
      </div>
      {error && <div className="mt-6"><ErrorLine onRetry={() => void loadFavourites(true)}>{error}</ErrorLine></div>}
      {!items && !error && <div className="mt-6"><Loading /></div>}
      {items && !mine.length && <p className="mt-6 font-serif text-xl text-ivory-3 italic">{t(`fav.empty.${open.id}`, open.empty)}</p>}
      <div key={tab} className="mt-6 space-y-8">
        {[...groups].map(([k, list]) => (
          <div key={k}>
            <div className="readout mb-3 uppercase">{works[k]?.title ?? list[0].title ?? t("fav.from_reading", "From your reading")}</div>
            <div className="grid gap-4 md:grid-cols-2">
              <AnimatePresence mode="popLayout">
                {list.map((f) => {
                  const d = door(f);
                  return (
                    <motion.article key={f.id} layout initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={spring} className="flex flex-col rounded-2xl border border-line bg-room-2/70 p-5">
                      <p className="flex-1 font-serif text-[19px] leading-snug text-ivory italic">{f.text ? `“${f.text.replace(/_/g, "")}”` : (f.title ?? t("fav.page_kept", "A page you kept"))}</p>
                      <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-2">
                        <span className="readout text-[9px]">{f.chapter != null ? `CH ${f.chapter}` : ""}</span>
                        <span className="flex items-center gap-3">
                          {d && (
                            <Link to={d.to} className="inline-flex items-center gap-1 text-xs text-maroon-3 hover:underline">
                              {t(`fav.door.${d.label.replace(/ /g, "_")}`, d.label)} <ArrowRight size={12} />
                            </Link>
                          )}
                          <FavouriteButton kind={f.kind} refId={f.ref} bookId={f.book_id ?? undefined} workId={f.work_id ?? undefined} chapter={f.chapter ?? undefined} text={f.text ?? undefined} title={f.title ?? undefined} />
                        </span>
                      </div>
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
