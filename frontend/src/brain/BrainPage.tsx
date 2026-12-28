import { AnimatePresence, motion } from "motion/react";
import { ArrowDown, ArrowLeft, ArrowUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, brainApi, companionApi, errorText, type BookContents, type BrainView, type Envelope, type Pin } from "@/lib/api";
import { fictionApi, type Relations, type WorldMap } from "@/lib/api-fiction";
import { readerApi, type ReaderProfile } from "@/lib/api-living";
import { local } from "@/lib/local";
import { t, useT } from "@/i18n";
import { Count, Scramble } from "@/ui/fx";
import { ErrorLine, cx, spring } from "@/ui/kit";
import { InkMap, Threads } from "./Panels";
import { worldApi, type ChapterTraits } from "@/lib/api-world";
import { forSurface } from "@/features/registry";
import { Mount } from "@/features/Host";
import { Web3D } from "./Web3D";
import { Skel } from "./Skel";
import { useBrainCount } from "./useBrainCount";
import type { BrainCount } from "@/lib/api-world";
import { VoiceAgent, setAgentContext, type AgentStep } from "@/ui/VoiceAgent";

/**
 * The Book Brain (PRD 6.3, R4) as a theatre in acts: what the book has told you, and nothing it
 * hasn't. Each act fills the screen; one turn of the wheel (or a swipe, or an arrow key) draws the
 * curtain to the next. It opens on what *you* keep coming back to.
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
  const [gone, setGone] = useState("");
  useT(); // re-render when the screen language changes
  const [traits, setTraits] = useState<ChapterTraits | null>(null);
  const [position] = useState(() => local.spot(id)?.position ?? 0);

  useEffect(() => {
    setGone("");
    api.book(id).then(setBook).catch((e) => setGone(errorText(e, t("brain.no_book", "This book couldn't be opened."))));
    fictionApi.relations(id, position).then(setRel).catch((e) => setErr(errorText(e, "The Story map couldn't load the people.")));
    fictionApi.map(id, position).then(setMap).catch(() => {});
    brainApi.view(id, position).then(setView).catch(() => {});
    companionApi.pins(id, position).then(setPins).catch(() => {});
    companionApi.envelopes(id, position).then(setEnvs).catch(() => {});
    readerApi.profile(id).then(setProfile).catch(() => {});
    worldApi.traits(id, local.spot(id)?.chapter ?? 0).then(setTraits).catch(() => {});
  }, [id, position]);
  const count = useBrainCount(id, position);
  // the Brain may still be reading when the page opens: draw again once it has more
  useEffect(() => {
    if (count) brainApi.view(id, position).then(setView).catch(() => {});
  }, [id, position, count?.people, count?.places, count?.threads, count?.working]);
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

  const scenes: Sec[] = [{ id: "prologue", n: "00", title: "Prologue", kicker: "WHAT YOU CARRY OUT OF THE BOOK" }, ...allSecs];
  const [idx, setIdx] = useState(0);
  const [dir, setDir] = useState(1);
  const lock = useRef(0);
  const go = useCallback(
    (to: number) => {
      const n = Math.max(0, Math.min(scenes.length - 1, to));
      if (n === idx || performance.now() < lock.current) return;
      lock.current = performance.now() + 1050;
      setDir(n > idx ? 1 : -1);
      setIdx(n);
    },
    [idx, scenes.length],
  );

  // the voice agent: "show me the map" moves to that act; a #act in the URL opens on it
  useEffect(() => {
    setAgentContext({ book_id: id, position, screen: "brain", language: book?.language ?? "en-IN" });
  }, [id, position, book]);
  useEffect(() => {
    const want = location.hash.slice(1);
    const i = scenes.findIndex((s) => s.id === want);
    if (i > 0) {
      setDir(1);
      setIdx(i);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rel, traits]);
  useEffect(() => {
    const on = (e: Event) => {
      const st = (e as CustomEvent<AgentStep>).detail;
      if (st.tool !== "brain_act") return;
      const i = scenes.findIndex((s) => s.id === String(st.args.act));
      if (i >= 0) {
        e.preventDefault();
        lock.current = 0;
        go(i);
      }
    };
    addEventListener("bb:agent-step", on);
    return () => removeEventListener("bb:agent-step", on);
  }, [go, scenes]);

  // one wheel turn / swipe / key = one act; inner scrollers get their own scroll first
  useEffect(() => {
    document.body.style.overflow = "hidden";
    const canScroll = (t: EventTarget | null, down: boolean) => {
      const el = (t as HTMLElement | null)?.closest?.("[data-scroll]") as HTMLElement | null;
      if (!el) return false;
      return down ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 1;
    };
    let acc = 0;
    let accT = 0;
    const wheel = (e: WheelEvent) => {
      const x = (e.target as HTMLElement | null)?.closest?.("[data-scroll-x]") as HTMLElement | null;
      if (x) {
        const d = e.deltaY || e.deltaX;
        const room = d > 0 ? x.scrollLeft + x.clientWidth < x.scrollWidth - 2 : x.scrollLeft > 1;
        if (room) {
          x.scrollLeft += d;
          return;
        }
      }
      if (canScroll(e.target, e.deltaY > 0)) return;
      const now = performance.now();
      if (now - accT > 220) acc = 0;
      accT = now;
      acc += e.deltaY;
      if (Math.abs(acc) > 60) {
        go(idx + (acc > 0 ? 1 : -1));
        acc = 0;
      }
    };
    let ty = 0;
    let tt: EventTarget | null = null;
    const ts = (e: TouchEvent) => {
      ty = e.touches[0].clientY;
      tt = e.target;
    };
    const te = (e: TouchEvent) => {
      const dy = ty - e.changedTouches[0].clientY;
      if (Math.abs(dy) > 70 && !canScroll(tt, dy > 0)) go(idx + (dy > 0 ? 1 : -1));
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable]")) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (["ArrowDown", "PageDown", " "].includes(e.key)) go(idx + 1);
      else if (["ArrowUp", "PageUp"].includes(e.key)) go(idx - 1);
      else return;
      e.preventDefault();
    };
    addEventListener("wheel", wheel, { passive: true });
    addEventListener("touchstart", ts, { passive: true });
    addEventListener("touchend", te);
    addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = "";
      removeEventListener("wheel", wheel);
      removeEventListener("touchstart", ts);
      removeEventListener("touchend", te);
      removeEventListener("keydown", key);
    };
  }, [go, idx]);

  const chapter = rel?.chapter ?? 0;
  const favs = profile?.favourite_people ?? [];
  const regulars = (profile as (ReaderProfile & { regulars?: string[] }) | null)?.regulars ?? [];
  const talk = (n: string) => nav(`/read/${id}?talk=${encodeURIComponent(n)}`);
  const scene = scenes[idx];
  const extraDef = extra.find((d) => d.id === scene.id);

  let content: ReactNode;
  if (scene.id === "prologue")
    content = (
      <Prologue bookId={id} position={position} count={count} view={view} book={book} profile={profile} favs={regulars} talk={talk} next={() => go(1)} />
    );
  else if (scene.id === "web") content = rel ? rel.nodes.length ? <Web3D rel={rel} favourites={favs} onTalk={talk} bookId={id} /> : <Nothing>{t("brain.nothing_web", "The people you meet, and what ties them, will appear here as you read.")}</Nothing> : err ? <ErrorLine>{err}</ErrorLine> : <Loading label="gathering everyone you've met…" />;
  else if (scene.id === "map") content = map ? map.places.length ? <InkMap map={map} chapter={chapter} /> : <Nothing>{t("brain.nothing_map", "The first place the book takes you will be drawn here.")}</Nothing> : <Loading label="drawing the places…" />;
  else if (scene.id === "threads")
    content = (
      <div data-scroll className="scroll-thin h-full overflow-y-auto pr-2">
        <Threads view={view} pins={pins} envs={envs} onGo={(p) => nav(`/read/${id}?at=${p}`)} />
      </div>
    );
  else if (scene.id === "timeline") content = view ? view.events.length ? <Timeline view={view} chapters={rel?.chapters ?? []} /> : <Nothing>{t("brain.nothing_time", "Your first chapter will appear here when you finish it.")}</Nothing> : <Loading label="remembering what happened…" />;
  else if (extraDef)
    content = (
      <div data-scroll className="scroll-thin mx-auto h-full max-w-5xl overflow-y-auto pr-2">
        <Mount def={extraDef} props={{ bookId: id, book, position, chapter, page: 0, language: book?.language ?? "en-IN", onJump: (p) => nav(`/read/${id}?at=${p}`), onClose: () => {} }} />
      </div>
    );

  if (gone)
    return (
      <div className="fixed inset-0 grid place-content-center justify-items-center gap-4 bg-[#070204] px-6 text-ivory">
        <ErrorLine>{gone}</ErrorLine>
        <Link to="/" className="readout inline-flex items-center gap-2 hover:text-ivory">
          <ArrowLeft size={12} /> {t("brain.to_library", "BACK TO LIBRARY")}
        </Link>
      </div>
    );

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#070204] text-ivory">
      <Stage idx={idx} />
      <VoiceAgent className="bottom-14 right-6" />

      <nav className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-4 px-6 py-4 sm:px-10">
        <Link to={`/read/${id}`} className="readout inline-flex items-center gap-2 hover:text-ivory">
          <ArrowLeft size={12} /> {t("brain.back", "BACK TO THE PAGE")}
        </Link>
        <div className="scroll-thin flex max-w-[60vw] gap-1 overflow-x-auto rounded-full border border-maroon-3/20 bg-[rgba(30,8,13,0.6)] p-1 backdrop-blur-md">
          {scenes.map((s, i) => (
            <button key={s.id} onClick={() => go(i)} className={cx("relative shrink-0 rounded-full px-3.5 py-1 text-xs transition-colors max-sm:min-h-10", idx === i ? "text-ivory" : "text-ivory-3 hover:text-ivory-2")}>
              {idx === i && <motion.span layoutId="brain-spy" className="absolute inset-0 rounded-full bg-maroon shadow-[0_0_24px_-4px_rgba(var(--glow),0.8)]" transition={spring} />}
              <span className="relative">{actTitle(s)}</span>
            </button>
          ))}
        </div>
        <span className="readout hidden text-maroon-3 md:inline">{chapter ? `CH ${chapter} · ` : ""}{t("brain.nothing_ahead", "NOTHING AHEAD")}</span>
      </nav>

      {/* act rail */}
      <div className="absolute top-1/2 right-5 z-30 hidden -translate-y-1/2 flex-col items-end gap-3 lg:flex">
        {scenes.map((s, i) => (
          <button key={s.id} onClick={() => go(i)} className="group flex items-center gap-3" aria-label={actTitle(s)}>
            <span className={cx("readout text-[9px] opacity-0 transition-opacity group-hover:opacity-100", idx === i && "text-maroon-3 opacity-100")}>{s.n}</span>
            <motion.span animate={{ height: idx === i ? 26 : 6, backgroundColor: idx === i ? "var(--maroon-3)" : "rgba(255,248,246,0.25)" }} transition={spring} className="w-[3px] rounded-full" />
          </button>
        ))}
      </div>

      <AnimatePresence initial={false} custom={dir}>
        <motion.section
          key={scene.id}
          custom={dir}
          variants={{
            enter: (d: number) => ({ opacity: 0, y: d * 140, scale: 1.06, filter: "blur(14px)" }),
            center: { opacity: 1, y: 0, scale: 1, filter: "blur(0px)" },
            exit: (d: number) => ({ opacity: 0, y: d * -90, scale: 0.9, filter: "blur(10px) brightness(0.4)" }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
          className="absolute inset-0 flex flex-col px-6 pt-20 pb-6 sm:px-16"
        >
          {scene.id !== "prologue" && <ActCard s={scene} />}
          <motion.div initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.9, ease: [0.22, 1, 0.36, 1] }} className="relative min-h-0 flex-1">
            {content}
          </motion.div>
        </motion.section>
      </AnimatePresence>

      {/* the curtain: a band of maroon light sweeps across on every change of act */}
      <AnimatePresence>
        <motion.div
          key={`curtain-${idx}`}
          initial={{ y: dir > 0 ? "100%" : "-100%" }}
          animate={{ y: dir > 0 ? "-100%" : "100%" }}
          transition={{ duration: 1.05, ease: [0.65, 0, 0.35, 1] }}
          className="pointer-events-none absolute inset-x-0 z-20 h-[60vh]"
          style={{ top: "20vh", background: "linear-gradient(180deg, transparent, rgba(var(--glow-deep),0.55) 35%, rgba(var(--glow),0.35) 50%, rgba(var(--glow-deep),0.55) 65%, transparent)", filter: "blur(30px)", opacity: idx === 0 && dir < 0 ? 0.6 : 1 }}
        />
      </AnimatePresence>

      <div className="readout absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-3 text-[9.5px]">
        {idx > 0 && (
          <button onClick={() => go(idx - 1)} className="inline-flex items-center gap-1 hover:text-ivory">
            <ArrowUp size={11} /> {actTitle(scenes[idx - 1]).toUpperCase()}
          </button>
        )}
        {idx > 0 && idx < scenes.length - 1 && <span className="text-ivory-3">·</span>}
        {idx < scenes.length - 1 && (
          <motion.button animate={{ y: [0, 3, 0] }} transition={{ duration: 2, repeat: Infinity }} onClick={() => go(idx + 1)} className="inline-flex items-center gap-1 text-ivory-2 hover:text-ivory">
            {t("brain.next", "NEXT")} · {actTitle(scenes[idx + 1]).toUpperCase()} <ArrowDown size={11} />
          </motion.button>
        )}
      </div>
    </div>
  );
}

// only the four fixed acts have keys; genre sections keep the registry's own wording
const actTitle = (s: Sec) => (SECTIONS.some((x) => x.id === s.id) ? t(`brain.title.${s.id}`, s.title) : s.title);
const actKicker = (s: Sec) => (SECTIONS.some((x) => x.id === s.id) ? t(`brain.kicker.${s.id}`, s.kicker) : s.kicker);

/** The house: deep maroon, a stage light from above that drifts as the acts change, and a floor. */
function Stage({ idx }: { idx: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_120%,rgba(110,18,34,0.55),transparent_60%),radial-gradient(70%_60%_at_0%_0%,rgba(80,12,26,0.5),transparent_70%),radial-gradient(60%_60%_at_100%_10%,rgba(70,10,22,0.45),transparent_70%)]" />
      <motion.div
        animate={{ x: `${(idx % 3) * 12 - 12}vw`, opacity: [0.75, 1, 0.75] }}
        transition={{ x: { duration: 1.6, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: 6, repeat: Infinity } }}
        className="absolute -top-[30vh] left-1/2 h-[120vh] w-[70vw] -translate-x-1/2"
        style={{ background: "conic-gradient(from 180deg at 50% 0%, transparent 42%, rgba(255,236,236,0.07) 47%, rgba(var(--glow),0.12) 50%, rgba(255,236,236,0.07) 53%, transparent 58%)", filter: "blur(18px)" }}
      />
      <div className="absolute inset-x-0 bottom-0 h-[38vh] bg-gradient-to-t from-[rgba(60,8,18,0.6)] to-transparent" />
      <div className="absolute inset-x-[8%] bottom-[9vh] h-px bg-gradient-to-r from-transparent via-[rgba(255,236,236,0.35)] to-transparent shadow-[0_0_30px_4px_rgba(var(--glow),0.35)]" />
      {/* grain + vignette */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(0,0,0,0.75))]" />
    </div>
  );
}

/** The card that announces each act: a huge outlined number, a decoding kicker, a chrome title. */
function ActCard({ s }: { s: Sec }) {
  return (
    <div className="relative mb-4 flex shrink-0 items-end gap-6">
      <motion.span
        initial={{ opacity: 0, x: -60, letterSpacing: "0.3em" }}
        animate={{ opacity: 1, x: 0, letterSpacing: "-0.04em" }}
        transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }}
        className="font-mono text-[clamp(4rem,9vw,8rem)] leading-[0.8] text-transparent [-webkit-text-stroke:1px_rgba(var(--glow),0.6)]"
      >
        {s.n}
      </motion.span>
      <div className="pb-1">
        <div className="readout text-maroon-3">
          {t("brain.act", "ACT")} {s.n} · <Scramble text={actKicker(s)} delay={250} />
        </div>
        <motion.h2
          initial={{ opacity: 0, y: 24, clipPath: "inset(0 0 100% 0)" }}
          animate={{ opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" }}
          transition={{ delay: 0.2, duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          className="chrome chrome-sweep mt-1 pb-[0.12em] font-serif text-[clamp(2.4rem,5vw,4.5rem)] leading-[1.1]"
          data-text={actTitle(s)}
        >
          {actTitle(s)}
        </motion.h2>
      </div>
      <motion.span initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.5, duration: 1.2, ease: [0.22, 1, 0.36, 1] }} className="mb-3 h-px flex-1 origin-left bg-gradient-to-r from-maroon-3/70 to-transparent" />
    </div>
  );
}

function Prologue({ bookId, position, count, book, view, profile, favs, talk, next }: { bookId: string; position: number; count: BrainCount | null; book: BookContents | null; view: BrainView | null; profile: ReaderProfile | null; favs: string[]; talk: (n: string) => void; next: () => void }) {
  useT();
  const heading = t("brain.everything", "Everything so far.");
  const open = (view?.threads ?? []).filter((t) => !t.resolved);
  const last = view?.events[view.events.length - 1];
  return (
    <div data-scroll className="scroll-thin flex h-full flex-col overflow-y-auto">
      <div className="readout mt-auto flex items-center gap-2 text-maroon-3">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-maroon-3" />
        <Scramble text={`${t("brain.story", "THE STORY OF YOUR READING")} · ${book?.title.toUpperCase() ?? ""}`} />
      </div>
      <motion.h1
        initial={{ opacity: 0, y: 40, filter: "blur(12px)" }}
        animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
        transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
        className="chrome chrome-sweep mt-4 shrink-0 pb-[0.12em] font-serif text-[clamp(3rem,7vw,6rem)] leading-[1.1] tracking-tight"
        data-text={heading}
      >
        {heading}
      </motion.h1>
      {last && <p className="mt-4 max-w-2xl shrink-0 font-serif text-lg text-ivory-3">{t("brain.last_saw", "Last you saw:")} {last.summary}</p>}
      {!count ? (
        <Skel className="mt-8 max-w-xl" />
      ) : (
        <div className="mt-8 grid max-w-4xl shrink-0 grid-cols-2 gap-8 sm:grid-cols-4">
          {[
            [count.people === 1 ? t("brain.person", "PERSON") : t("brain.people", "PEOPLE"), count.people],
            [count.bonds === 1 ? t("brain.bond", "BOND") : t("brain.bonds", "BONDS"), count.bonds],
            [count.places === 1 ? t("brain.place", "PLACE") : t("brain.places", "PLACES"), count.places],
            [count.threads === 1 ? t("brain.open_question", "OPEN QUESTION") : t("brain.open_questions", "OPEN QUESTIONS"), count.threads],
          ].map(([k, v], i) => (
            <motion.div key={k as string} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ ...spring, delay: 0.5 + i * 0.12 }} className="border-l border-maroon-3/40 pl-4">
              <Count value={v as number} className="block font-mono text-5xl text-ivory" />
              <span className="readout">{k}</span>
            </motion.div>
          ))}
        </div>
      )}
      {open.length > 0 && (
        <ul className="mt-8 max-w-2xl shrink-0 space-y-2">
          {open.slice(-2).map((q) => (
            <li key={q.question}>
              <Link to={`/read/${bookId}`} className="block border-l-2 border-maroon-3/70 pl-3 font-serif text-lg text-ivory italic hover:text-maroon-3">
                {q.question} <span className="readout block not-italic">{t("brain.read_on", "READ ON")} →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <AskBrain bookId={bookId} position={position} language={book?.language ?? "en-IN"} />
      {(favs.length > 0 || (profile?.open_curiosities.length ?? 0) > 0) && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.2 }} className="mt-8 max-w-3xl shrink-0 font-serif text-2xl leading-snug text-ivory-2">
          {favs.length > 0 && (
            <>
              {t("brain.keep_coming", "You keep coming back to")}{" "}
              {favs.map((f, i) => (
                <span key={f}>
                  <button onClick={() => talk(f)} className="text-ivory underline decoration-maroon-3/60 decoration-1 underline-offset-4 hover:text-maroon-3">
                    {f}
                  </button>
                  {i < favs.length - 2 ? ", " : i === favs.length - 2 ? ` ${t("common.and", "and")} ` : ""}
                </span>
              ))}
              .{" "}
            </>
          )}
          {profile?.open_curiosities[0] && <span className="text-ivory-3 italic">{t("brain.wondering", "Still wondering:")} “{profile.open_curiosities[0]}”</span>}
        </motion.div>
      )}
      <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.6 }} onClick={next} className="readout mt-8 inline-flex w-fit shrink-0 items-center gap-2 rounded-full border border-maroon-3/40 px-5 py-2.5 text-ivory-2 hover:border-maroon-3 hover:text-ivory">
        {t("brain.raise", "RAISE THE CURTAIN")} <ArrowDown size={12} />
      </motion.button>
      <span className="mb-auto" />
    </div>
  );
}

function Nothing({ children }: { children: ReactNode }) {
  return <p className="grid h-[40vh] place-items-center text-center font-serif text-2xl text-ivory-3 italic">{children}</p>;
}

/** Ask what you've read; the answer never goes past your page. */
function AskBrain({ bookId, position, language }: { bookId: string; position: number; language: string }) {
  useT();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [err, setErr] = useState("");
  return (
    <form
      className="mt-8 w-full max-w-2xl shrink-0"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!q.trim() || busy) return;
        setBusy(true);
        setErr("");
        setAnswer("");
        try {
          setAnswer((await companionApi.ask(bookId, q.trim(), position, "companion", language)).text);
        } catch (x) {
          setErr(errorText(x, "Couldn't prepare this. Try again in a moment."));
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="flex gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("brain.ask_label", "Ask the Story map")} placeholder={t("brain.ask_hint", "Ask the Story map: who was that, and why?")} className="min-w-0 flex-1 rounded-full border border-maroon-3/40 bg-transparent px-4 py-2.5 text-ivory placeholder:text-ivory-3 focus:outline-none" />
        <button disabled={busy || !q.trim()} className="rounded-full bg-maroon px-5 text-sm text-ivory disabled:opacity-30">{t("brain.ask", "Ask")}</button>
      </div>
      {busy && <Skel lines={2} className="mt-3" />}
      {answer && <p className="mt-3 font-serif text-lg text-ivory">{answer}</p>}
      {err && <ErrorLine>{err}</ErrorLine>}
    </form>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <div aria-label={label} className="grid h-[50vh] place-items-center">
      <Skel lines={5} className="w-full max-w-xl" />
    </div>
  );
}

/** What happened: chapter cards on a lit rail; the wheel slides it sideways, then moves to the next act. */
function Timeline({ view, chapters }: { view: BrainView; chapters: { index: number; title: string }[] }) {
  const by = new Map<number, string[]>();
  for (const e of view.events) by.set(e.chapter, [...(by.get(e.chapter) ?? []), e.summary]);
  const chs = [...by.keys()].sort((a, b) => a - b);
  return (
    <div data-scroll-x className="scroll-thin flex h-full items-stretch gap-8 overflow-x-auto overflow-y-hidden pb-6">
      {chs.map((c, i) => (
        <motion.section key={c} initial={{ opacity: 0, y: 40, rotateY: -20 }} animate={{ opacity: 1, y: 0, rotateY: 0 }} transition={{ delay: 0.5 + Math.min(i, 6) * 0.1, duration: 0.8, ease: [0.22, 1, 0.36, 1] }} className="flex w-[min(440px,82vw)] shrink-0 flex-col self-start max-h-full rounded-2xl first:ml-auto last:mr-auto border border-maroon-3/15 bg-[rgba(25,6,11,0.55)] p-5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <span className="font-mono text-4xl text-ivory">{String(c).padStart(2, "0")}</span>
            <span className="h-px flex-1 bg-gradient-to-r from-maroon-3 to-transparent" />
          </div>
          <div className="readout mt-1 truncate">{chapters.find((x) => x.index === c)?.title.toUpperCase()}</div>
          <ol data-scroll className="scroll-thin mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto border-l border-line pl-4">
            {by.get(c)!.map((t, j) => (
              <li key={j} className="relative font-serif text-[15px] leading-snug text-ivory-2">
                <span className="absolute top-2 -left-[19.5px] h-1.5 w-1.5 rounded-full bg-maroon-3" />
                {t}
              </li>
            ))}
          </ol>
        </motion.section>
      ))}
    </div>
  );
}
