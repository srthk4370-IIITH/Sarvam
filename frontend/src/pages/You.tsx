import { motion } from "motion/react";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { forSurface } from "@/features/registry";
import { Mount } from "@/features/Host";
import { Favourites } from "@/foryou/Favourites";
import { Notes } from "@/foryou/Notes";
import { ProfileHero } from "@/foryou/ProfileHero";
import { lastSpot } from "@/lib/local";
import { spring } from "@/ui/kit";

/** You (PRD 6.3, 7.14): your public face, what you kept, and what you said. Numbers live in Settings. */
export function You() {
  const nav = useNavigate();
  const { hash } = useLocation();
  // /you#reads-you (the "Adapted" chip) opens Settings at "Your data"
  useEffect(() => {
    if (hash !== "#reads-you") return;
    const t = setTimeout(() => {
      dispatchEvent(new CustomEvent("bb:open-settings", { detail: { section: "data" } }));
      nav("/you", { replace: true });
    }, 0);
    return () => clearTimeout(t);
  }, [hash, nav]);

  const last = lastSpot();
  return (
    <div className="mx-auto w-full max-w-5xl px-6 pt-10 pb-24 sm:px-10">
      <ProfileHero />
      <Favourites />
      <Notes />
      {forSurface("you", ["any"])
        .filter((d) => !["onboarding", "today", "streak", "add_book", "page_report", "export_book"].includes(d.id))
        .map((d, i) => (
          <motion.section key={d.id} initial={{ opacity: 0, y: 40 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-60px" }} transition={{ ...spring, delay: i * 0.03 }} className="mt-16">
            <div className="readout text-maroon-3">{d.blurb.toUpperCase()}</div>
            <h2 className="mt-2 mb-5 font-serif text-4xl text-ivory">{d.title}</h2>
            <Mount def={d} props={{ bookId: last?.bookId ?? "", book: null, position: last?.spot.position ?? 0, chapter: last?.spot.chapter ?? 0, page: last?.spot.page ?? 0, language: "en-IN", onJump: (p) => { if (last) nav(`/read/${last.bookId}?at=${p}`); }, onClose: () => {} }} />
          </motion.section>
        ))}
    </div>
  );
}
