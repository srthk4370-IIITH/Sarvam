import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { ArrowDown, ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, brainApi, companionApi, errorText, type BookContents, type BrainView, type Envelope, type Pin } from "@/lib/api";
import { fictionApi, type Relations, type WorldMap } from "@/lib/api-fiction";
import { readerApi, type ReaderProfile } from "@/lib/api-living";
import { local } from "@/lib/local";
import { Count, Scramble } from "@/ui/fx";
import { ErrorLine, Ink, cx, spring } from "@/ui/kit";
import { Room } from "@/ui/Room";
import { InkMap, Threads } from "./Panels";
import { worldApi, type ChapterTraits } from "@/lib/api-world";
import { forSurface } from "@/features/registry";
import { Mount } from "@/features/Host";
import { Web3D } from "./Web3D";

/**
 * The Book Brain (PRD 6.3, R4) as one scrolling story: what the book has told you, and nothing it
 * hasn't. The web of people in depth, the places, the questions still open, and what happened,
 * each arriving as you scroll. It opens with what *you* keep coming back to.
 */

type Sec = { id: string; n: string; title: string; kicker: string };
const SECTIONS: readonly Sec[] = [
  { id: "web", n: "01", title: "The web", kicker: "WHO IS BOUND TO WHOM" },
  { id: "map", n: "02", title: "The map", kicker: "WHERE IT HAPPENS" },
  { id: "threads", n: "03", title: "Open threads", kicker: "WHAT IS STILL UNANSWERED" },
  { id: "timeline", n: "04", title: "What happened", kicker: "CHAPTER BY CHAPTER" },
] as const;

export function BrainPage() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const [book, setBook] = useState<BookContents | null>(null);
  const [rel, setRel] = useState<Relations | null>(null);
  const [map, setMap] = useState<WorldMap | null>(null);
  const [view, setView] = useState<BrainView | null>(null);
  const [pins, setPins] = useState<Pin[]>([]);
  const [envs, setEnvs] = useState<Envelope[]>([]);
  const [profile, setProfile] = useState<ReaderProfile | null>(null);
  const [err, setErr] = useState("");
  const [active, setActive] = useState("web");
  const [traits, setTraits] = useState<ChapterTraits | null>(null);
  const [position] = useState(() => local.spot(id)?.position ?? 0);

  useEffect(() => {
    api.book(id).then(setBook).catch(() => {});
    fictionApi.relations(id, position).then(setRel).catch((e) => setErr(errorText(e, "The Brain couldn't load the people.")));
    fictionApi.map(id, position).then(setMap).catch(() => {});
    brainApi.view(id, position).then(setView).catch(() => {});
    companionApi.pins(id, position).then(setPins).catch(() => {});
    companionApi.envelopes(id, position).then(setEnvs).catch(() => {});
    readerApi.profile(id).then(setProfile).catch(() => {});
    worldApi.traits(id, local.spot(id)?.chapter ?? 0).then(setTraits).catch(() => {});
  }, [id, position]);
  // genre sections: the tools that are reflective rather than in-the-moment (clues, codex, timeline, argument map...)
  const g = traits?.genre;
  const extra = forSurface("brain", [g?.primary, g?.secondary]).filter((d) => {
    const kw = d.keywords ?? [];
    if ((traits?.active ?? []).some((x) => x.feature === d.id)) return true;
    if (kw.includes("mystery")) return g?.subgenre === "mystery_thriller";
    if (kw.includes("fantasy")) return g?.subgenre === "fantasy_scifi";
    if (kw.includes("classic")) return !!g?.classic;
    return true;
  });
  const allSecs: Sec[] = [
    ...SECTIONS.slice(0, 3),
    ...extra.map((d, i) => ({ id: d.id, n: String(4 + i).padStart(2, "0"), title: d.title, kicker: d.blurb.toUpperCase() })),
    { ...SECTIONS[3], n: String(4 + extra.length).padStart(2, "0") },
  ];

  // which section is in view
  useEffect(() => {
    const io = new IntersectionObserver((es) => es.forEach((e) => e.isIntersecting && setActive(e.target.id)), { rootMargin: "-45% 0px -50% 0px" });
    allSecs.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel, map, view, traits]);

  const { scrollYProgress } = useScroll();
  const bar = useSpring(scrollYProgress, { stiffness: 120, damping: 30 });
  const heroY = useTransform(scrollYProgress, [0, 0.2], [0, -120]);
  const heroO = useTransform(scrollYProgress, [0, 0.15], [1, 0]);
  const chapter = rel?.chapter ?? 0;
  const favs = profile?.favourite_people ?? [];
  const talk = (n: string) => nav(`/read/${id}?talk=${encodeURIComponent(n)}`);

  return (
    <div className="relative min-h-dvh">
      <Room />
      <motion.div className="fixed top-0 left-0 z-40 h-[2px] w-full origin-left bg-gradient-to-r from-maroon to-maroon-3" style={{ scaleX: bar }} />

      <nav className="sticky top-0 z-30 flex items-center justify-between gap-4 px-6 py-4 backdrop-blur-md sm:px-10">
        <Link to={`/read/${id}`} className="readout inline-flex items-center gap-2 hover:text-ivory">
          <ArrowLeft size={12} /> BACK TO THE PAGE
        </Link>
        <div className="flex gap-1 rounded-full border border-line bg-room-2/60 p-1">
          {allSecs.map((s) => (
            <a
              key={s.id}
              href={`#${s.id}`}
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth" });
              }}
              className={cx("relative rounded-full px-3.5 py-1 text-xs transition-colors", active === s.id ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}
            >
              {active === s.id && <motion.span layoutId="brain-spy" className="absolute inset-0 rounded-full bg-maroon" transition={spring} />}
              <span className="relative">{s.title}</span>
            </a>
          ))}
        </div>
        <span className="readout hidden text-maroon-3 md:inline">CH {chapter} · NOTHING AHEAD</span>
      </nav>

      <motion.header style={{ y: heroY, opacity: heroO }} className="relative flex min-h-[80vh] flex-col justify-center px-6 sm:px-16">
        <div className="readout flex items-center gap-2 text-maroon-3">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-maroon-3" />
          <Scramble text={`THE BOOK BRAIN · ${book?.title.toUpperCase() ?? ""}`} />
        </div>
        <h1 className="chrome chrome-sweep mt-4 font-serif text-[clamp(3.5rem,10vw,9rem)] leading-[0.9] tracking-tight" data-text="Everything so far.">
          Everything so far.
        </h1>
        <div className="mt-10 grid max-w-4xl grid-cols-2 gap-8 sm:grid-cols-4">
          {[
            ["PEOPLE", rel?.nodes.length ?? 0],
            ["BONDS", rel?.links.length ?? 0],
            ["PLACES", map?.places.length ?? 0],
            ["OPEN QUESTIONS", (view?.threads ?? []).filter((t) => !t.resolved).length],
          ].map(([k, v], i) => (
            <motion.div key={k as string} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.3 + i * 0.08 }}>
              <Count value={v as number} className="block font-mono text-5xl text-ivory" />
              <span className="readout">{k}</span>
            </motion.div>
          ))}
        </div>
        {(favs.length > 0 || (profile?.open_curiosities.length ?? 0) > 0) && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} className="mt-12 max-w-3xl font-serif text-2xl leading-snug text-ivory-2">
            {favs.length > 0 && (
              <>
                You keep coming back to{" "}
                {favs.map((f, i) => (
                  <span key={f}>
                    <button onClick={() => talk(f)} className="text-ivory underline decoration-maroon-3/60 decoration-1 underline-offset-4 hover:text-maroon-3">
                      {f}
                    </button>
                    {i < favs.length - 2 ? ", " : i === favs.length - 2 ? " and " : ""}
                  </span>
                ))}
                .{" "}
              </>
            )}
            {profile?.open_curiosities[0] && <span className="text-ivory-3 italic">Still wondering: “{profile.open_curiosities[0]}”</span>}
          </motion.div>
        )}
        <motion.div animate={{ y: [0, 8, 0] }} transition={{ duration: 2, repeat: Infinity }} className="readout absolute bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
          SCROLL <ArrowDown size={12} />
        </motion.div>
      </motion.header>

      {err && (
        <div className="mx-10 max-w-lg">
          <ErrorLine>{err}</ErrorLine>
        </div>
      )}

      <Section s={SECTIONS[0]}>{rel ? <Web3D rel={rel} favourites={favs} onTalk={talk} /> : !err && <Loading label="gathering everyone you've met…" />}</Section>
      <Section s={SECTIONS[1]}>{map ? <InkMap map={map} chapter={chapter} /> : <Loading label="drawing the places…" />}</Section>
      <Section s={SECTIONS[2]}>
        <Threads view={view} pins={pins} envs={envs} onGo={(p) => nav(`/read/${id}?at=${p}`)} />
      </Section>
      {extra.map((d, i) => (
        <Section key={d.id} s={allSecs[3 + i]}>
          <div className="mx-auto max-w-6xl px-6 sm:px-16">
            <Mount def={d} props={{ bookId: id, book, position, chapter, page: 0, language: book?.language ?? "en-IN", onJump: (p) => nav(`/read/${id}?at=${p}`), onClose: () => {} }} />
          </div>
        </Section>
      ))}
      {view ? (
        <Timeline view={view} chapters={rel?.chapters ?? []} n={allSecs[allSecs.length - 1].n} />
      ) : (
        <Section s={SECTIONS[3]}>
          <Loading label="remembering what happened…" />
        </Section>
      )}
      <div className="h-[20vh]" />
    </div>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div className="grid h-[50vh] place-items-center">
      <Ink label={label} />
    </div>
  );
}

/** A chapter of the Brain: its big number drifts as you scroll, the title decodes when it arrives. */
function Section({ s, children }: { s: Sec; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [80, -80]);
  const [seen, setSeen] = useState(false);
  return (
    <section id={s.id} ref={ref} className="relative scroll-mt-20 py-20">
      <motion.span style={{ y }} aria-hidden className="pointer-events-none absolute top-4 right-8 font-mono text-[clamp(6rem,16vw,14rem)] leading-none text-white/[0.035]">
        {s.n}
      </motion.span>
      <motion.div onViewportEnter={() => setSeen(true)} viewport={{ once: true, margin: "-20%" }} initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} transition={spring} className="mb-8 px-6 sm:px-16">
        <div className="readout text-maroon-3">
          {s.n} · {seen ? <Scramble text={s.kicker} /> : s.kicker}
        </div>
        <h2 className="mt-2 font-serif text-5xl text-ivory">{s.title}</h2>
      </motion.div>
      <motion.div initial={{ opacity: 0, y: 60, scale: 0.97 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true, margin: "-10%" }} transition={{ type: "spring", stiffness: 60, damping: 18 }}>
        {children}
      </motion.div>
    </section>
  );
}

/** What happened, as a strip that slides sideways while you scroll down. */
function Timeline({ view, chapters, n }: { view: BrainView; chapters: { index: number; title: string }[]; n: string }) {
  const ref = useRef<HTMLElement>(null);
  const by = new Map<number, string[]>();
  for (const e of view.events) by.set(e.chapter, [...(by.get(e.chapter) ?? []), e.summary]);
  const chs = [...by.keys()].sort((a, b) => a - b);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const travel = Math.max(0, chs.length * 362 - (typeof window !== "undefined" ? innerWidth - 160 : 900));
  const x = useTransform(scrollYProgress, [0, 1], [0, -travel]);
  const s = { ...SECTIONS[3], n };
  return (
    <section id="timeline" ref={ref} className="relative scroll-mt-20" style={{ height: `${100 + chs.length * 25}vh` }}>
      <div className="sticky top-16 flex h-[calc(100vh-4rem)] flex-col justify-center overflow-hidden">
        <div className="mb-8 px-6 sm:px-16">
          <div className="readout text-maroon-3">
            {s.n} · {s.kicker}
          </div>
          <h2 className="mt-2 font-serif text-5xl text-ivory">{s.title}</h2>
        </div>
        <motion.div style={{ x }} className="flex gap-8 px-6 sm:px-16">
          {chs.map((c) => (
            <section key={c} className="w-[330px] shrink-0">
              <div className="flex items-center gap-3">
                <span className="font-mono text-4xl text-ivory">{String(c).padStart(2, "0")}</span>
                <span className="h-px flex-1 bg-gradient-to-r from-maroon-3 to-transparent" />
              </div>
              <div className="readout mt-1 truncate">{chapters.find((x) => x.index === c)?.title.toUpperCase()}</div>
              <ol className="mt-4 space-y-3 border-l border-line pl-4">
                {by.get(c)!.map((t, j) => (
                  <motion.li key={j} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ ...spring, delay: j * 0.05 }} className="relative font-serif text-[15px] leading-snug text-ivory-2">
                    <span className="absolute top-2 -left-[19.5px] h-1.5 w-1.5 rounded-full bg-ivory-3" />
                    {t}
                  </motion.li>
                ))}
              </ol>
            </section>
          ))}
        </motion.div>
      </div>
    </section>
  );
}
