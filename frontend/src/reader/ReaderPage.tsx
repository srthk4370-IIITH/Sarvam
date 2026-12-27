import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ChevronRight, Headphones as HeadphonesIcon, Pause, Sparkles } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { API, api, companionApi, errorText, type BookContents, type CastClip, type Envelope, type Page, type Pin } from "@/lib/api";
import { livingApi, readerApi, track, NEUTRAL_SCENE, type Annotations, type Entity, type ReaderProfile } from "@/lib/api-living";
import { fictionApi, type Relations } from "@/lib/api-fiction";
import { getImpressions, type Impression } from "@/lib/api-genre";
import { worldApi, type ChapterTraits } from "@/lib/api-world";
import { byId, forSurface, named, search } from "@/features/registry";
import { FeatureSheet } from "@/features/Host";
import type { FeatureDef } from "@/features/types";
import { Settings2 } from "lucide-react";
import { local } from "@/lib/local";
import { VoiceQueue, moment as playMoment } from "@/lib/sound";
import { locate, threadsFrom, type LooseThread } from "@/lib/threads";
import { MODE_LABEL, ModeIcon, useMode } from "@/shell/Shell";
import { seedWho, whoColor } from "@/ui/who";
import { Room } from "@/ui/Room";
import { ErrorLine, Ink, Panel, cx, softSpring } from "@/ui/kit";
import { useReadingTracker } from "@/features/you";
import { FoldablePassage, useFold } from "@/features/reading";
import { getOtherVoice } from "@/lib/api-genre";
import { studyApi } from "@/lib/api-study";
import { WispEmber, QueryMark } from "./Margin";
import { Adapted } from "@/ui/Adapted";
import { Reticle } from "@/ui/fx";
import { ArrivingEnvelope } from "./Arrivals";
import { CmdIcons, CommandLine, type Command } from "./CommandLine";
import { Dossiers, type PersonMeta } from "./Dossiers";
import { MomentCaption, useMoments } from "./Moments";
import { AskPanel, PonderCard, TalkStage } from "./Conversations";
import { EnvelopeReveal, SealComposer } from "./Envelope";
import { Leaf, LivingText } from "./Leaf";
import { PresenceCard } from "./People";
import { MarginPins } from "./Pins";
import { Desk, SelectionBar, useSelection } from "./Tools";
import { useAtmosphere } from "./useAtmosphere";

const { Headphones, MessagesSquare, Mail, Brain, Music2 } = CmdIcons;

const saveCliff = named<never>("saveCliff") as unknown as ((bookId: string, position: number) => void) | null;
const SettingsSheet = named<{ bookId?: string; onClose: () => void; children?: ReactNode }>("SettingsSheet");
const Narrator = byId("narrator_audition")?.component ?? null;
type MP = import("@/features/types").FeatureProps;
const Moments = {
  opening: named<MP>("OpeningMoment"),
  previously: named<MP & { awayMs: number }>("PreviouslyMoment"),
  echo: named<MP>("EchoMoment"),
  reveal: named<MP>("RevealMoment"),
  decision: named<MP>("DecisionMoment"),
  cliff: named<MP>("CliffMoment"),
  wrapup: named<MP>("WrapUpMoment"),
  ending: named<MP>("EndOfBookMoment"),
};

export function ReaderPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const moments = useMoments();
  const { mode, toggle: toggleMode } = useMode();

  const [book, setBook] = useState<BookContents | null>(null);
  const [fatal, setFatal] = useState("");
  const [at, setAt] = useState<{ chapter: number; page: number } | null>(null);
  const target = useRef<number | null>(null);
  const hops = useRef(0);
  const [page, setPage] = useState<Page | null>(null);
  const [pageErr, setPageErr] = useState("");
  const [dir, setDir] = useState<1 | -1>(1);

  const [ann, setAnn] = useState<Annotations | null>(null);
  const [impressions, setImpressions] = useState<Impression[]>([]);
  const [pins, setPins] = useState<Pin[]>([]);
  const [freshPin, setFreshPin] = useState<string | null>(null);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [reveal, setReveal] = useState<Envelope | null>(null);
  const [threads, setThreads] = useState<LooseThread[]>([]);
  const [people, setPeople] = useState<string[]>([]);
  const [brain, setBrain] = useState<{ people: PersonMeta[]; events: { summary: string; chapter: number }[]; places: number } | null>(null);
  const [freshPerson, setFreshPerson] = useState<string | null>(null);
  const [reticle, setReticle] = useState<{ el: HTMLElement; label: string } | null>(null);
  const [offer, setOffer] = useState<{ question: string; rect: DOMRect } | null>(null);
  const [offerOwn, setOfferOwn] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [profile, setProfile] = useState<ReaderProfile | null>(null);
  const [rel, setRel] = useState<Relations | null>(null);
  const [traits, setTraits] = useState<ChapterTraits | null>(null);
  const [tool, setTool] = useState<{ def: FeatureDef; selection?: { text: string; position: number } } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [arrival] = useState(() => {
    const spot = local.spot(id);
    return { first: !spot, awayMs: spot ? Date.now() - spot.at : 0, at: Date.now() };
  });
  const [arrivalShown, setArrivalShown] = useState(true);

  const [openEnt, setOpenEnt] = useState<{ entity: Entity; el: HTMLElement } | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [askSeed, setAskSeed] = useState<{ q: string; n: number } | null>(null);
  const [talk, setTalk] = useState<{ who: string | null } | null>(null);
  const [sealOpen, setSealOpen] = useState(false);
  const [ponderOpen, setPonderOpen] = useState(false);
  const [awake, setAwake] = useState(true);

  // voice
  const voice = useMemo(() => new VoiceQueue(), []);
  const [speaking, setSpeaking] = useState(false);
  const [speaker, setSpeaker] = useState<string | null>(null);
  // read-along (Living Book pass): the page-local passages the current clip is voicing
  const [voicedIdx, setVoicedIdx] = useState<number[]>([]);
  const [preparing, setPreparing] = useState(false);
  const clips = useRef<CastClip[] | null>(null);
  useEffect(() => {
    voice.subscribe(
      (on) => {
        setSpeaking(on);
        if (!on && saveCliff && posRef.current) saveCliff(id, posRef.current);
      },
      (i) => {
        setSpeaker(clips.current?.[i]?.speaker ?? null);
        setVoicedIdx(clips.current?.[i]?.passages ?? []);
      },
    );
    return () => voice.stop();
  }, [voice]);

  const textRef = useRef<HTMLDivElement>(null);
  const { picked, clear: clearPick } = useSelection(textRef);
  const language = book?.language ?? "en-IN";

  // ---------- open the book where the reader left it ----------
  useEffect(() => {
    api
      .book(id)
      .then((b) => {
        setBook(b);
        const spot = local.spot(id);
        const go = params.get("at");
        if (go) {
          target.current = Number(go);
          setAt(locate(b, Number(go)));
        }
        else if (spot && spot.chapter < b.toc.length) setAt({ chapter: spot.chapter, page: Math.min(spot.page, Math.max(b.toc[spot.chapter].pages - 1, 0)) });
        else setAt({ chapter: b.toc.length > 1 ? 1 : 0, page: 0 });
        const t = params.get("talk");
        if (t) setTalk({ who: t });
      })
      .catch((e) => setFatal(errorText(e, "Couldn't open this book.")));
  }, [id, params]);

  useEffect(() => {
    if (!at) return;
    let off = false;
    voice.stop();
    clips.current = null;
    setPageErr("");
    api
      .page(id, at.chapter, at.page)
      .then((p) => {
        if (off) return;
        // locate() estimates the page; step until the page really holds the target position
        const t = target.current;
        const first = p.passages[0]?.start ?? 0;
        const lastP = p.passages[p.passages.length - 1];
        const end = lastP ? lastP.start + lastP.sentences.length - 1 : first; // positions count sentences
        if (t != null && t > end && p.page + 1 < p.pages_in_chapter && hops.current < 12) {
          hops.current++;
          return setAt({ chapter: p.chapter, page: p.page + 1 });
        }
        if (t != null && t < first && p.page > 0 && hops.current < 12) {
          hops.current++;
          return setAt({ chapter: p.chapter, page: p.page - 1 });
        }
        target.current = null;
        hops.current = 0;
        setPage(p);
      })
      .catch((e) => !off && setPageErr(errorText(e)));
    return () => {
      off = true;
    };
  }, [id, at, voice]);

  const posRef = useRef(0);
  const position = page ? page.passages[page.passages.length - 1].start + page.passages[page.passages.length - 1].sentences.length - 1 : 0;

  useEffect(() => {
    posRef.current = position;
  }, [position]);
  // minutes, pages, streak and goal (G3, G7): what the reading counts for
  useReadingTracker(page ? id : null, position, (r) => {
    if (r.events.includes("goal_met")) moments.push({ id: `goal:${new Date().toDateString()}`, kicker: "TODAY'S GOAL · MET", line: `${r.today.minutes} minutes today. That counts.`, sound: "answer", ms: 5000 });
    if (r.events.includes("freeze_earned")) moments.push({ id: `freeze:${Date.now()}`, kicker: "STREAK FREEZE · EARNED", line: "Reading earned you a day off when life gets in the way.", ms: 5000 });
  });
  useEffect(() => {
    if (page) local.setSpot(id, { chapter: page.chapter, page: page.page, position, at: Date.now() });
  }, [id, page, position]);

  // ---------- per page: the scene, names, people, your pins and seals ----------
  const refreshPins = useCallback(
    (pos: number, announce: boolean) =>
      companionApi
        .pins(id, pos)
        .then((list) =>
          setPins((prev) => {
            if (announce) {
              const now = list.find((p) => p.answered && prev.find((q) => q.id === p.id && !q.answered));
              if (now)
                moments.push({
                  id: `ans:${now.id}`,
                  kicker: "YOUR PIN · ANSWERED",
                  line: `The book just answered “${now.question}”`,
                  why: "You asked this pages ago. The answer is in the text now.",
                  sound: "answer",
                  ms: 7000,
                  action: now.answer_position != null ? { label: "show me", run: () => jumpRef.current(now.answer_position!) } : undefined,
                });
            }
            return list;
          }),
        )
        .catch(() => {}),
    [id, moments.push],
  );
  const jumpRef = useRef<(p: number) => void>(() => {});
  const refreshEnvelopes = useCallback(
    (pos: number) =>
      companionApi
        .envelopes(id, pos)
        .then((list) =>
          setEnvelopes((prev) => {
            const opened = list.find((e) => e.status === "opened" && prev.find((p) => p.id === e.id)?.status === "sealed");
            if (opened) setReveal(opened);
            return list;
          }),
        )
        .catch(() => {}),
    [id],
  );

  useEffect(() => {
    if (!page) return;
    let off = false;
    setOpenEnt(null);
    setPonderOpen(false);
    livingApi
      .annotations(id, page, position)
      .then((a) => {
        if (off) return;
        setAnn(a);
        local.set(`lastRoom:${id}`, { scene: a.scene, present: a.present.map((p) => p.name).slice(0, 4), chapter: page.chapter_title });
      })
      .catch(() => !off && setAnn({ scene: NEUTRAL_SCENE, entities: [], present: [], ponder: null, wisp: null }));
    getImpressions(id, position).then((r) => !off && setImpressions(r.impressions)).catch(() => {});
    void refreshPins(position, true);
    void refreshEnvelopes(position);
    worldApi
      .brainView(id, position)
      .then((v) => {
        if (off || !v) return;
        setPeople(v.people.map((p) => p.name));
        seedWho(v.people.map((p) => p.name));
        setBrain({ people: v.people.map((p, i) => ({ name: p.name, about: p.about, first_chapter: p.first_chapter, id: i })), events: v.events, places: v.places.length });
        setThreads(threadsFrom([], [], v.threads, book));
      })
      .catch(() => {});
    return () => {
      off = true;
    };
    // once per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page]);

  // what this reader keeps coming back to: refreshed each chapter, and after you ask or talk
  useEffect(() => {
    if (!page) return;
    readerApi.profile(id).then(setProfile).catch(() => {});
    fictionApi.relations(id, position).then(setRel).catch(() => {});
    worldApi.traits(id, page.chapter).then(setTraits).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page?.chapter]);
  const stagePeople = useMemo(
    () =>
      (brain?.people ?? []).map((p) => ({
        name: p.name,
        about: p.about,
        first_chapter: p.first_chapter,
        bonds: (rel?.links ?? []).filter((l) => l.a === p.name || l.b === p.name).map((l) => ({ name: l.a === p.name ? l.b : l.a, label: l.label })),
      })),
    [brain, rel],
  );

  // which tools this book (and this chapter, and this reader) calls for
  const genres = useMemo(() => [traits?.genre?.primary, traits?.genre?.secondary], [traits]);
  // sub-genre gate: mystery tools only for mysteries, codex for fantasy, classics tools for classics, epics tools only when the book calls for them
  const fits = useCallback(
    (def: FeatureDef) => {
      const g = traits?.genre;
      const kw = def.keywords ?? [];
      if ((traits?.active ?? []).some((a) => a.feature === def.id)) return true;
      if (kw.includes("mystery")) return g?.subgenre === "mystery_thriller";
      if (kw.includes("fantasy")) return g?.subgenre === "fantasy_scifi";
      if (kw.includes("romance")) return g?.subgenre === "romance_drama";
      if (kw.includes("classic")) return !!g?.classic;
      if (kw.includes("epic") || kw.includes("myth")) return false;
      return true;
    },
    [traits],
  );
  const deskTools = useMemo(() => {
    const active = new Map((traits?.active ?? []).map((a) => [a.feature, a.why]));
    return [...forSurface("desk", genres), ...forSurface("line", genres).filter((d) => d.id === "research_behind")]
      .filter(fits)
      .map((def) => ({ def, why: active.get(def.id), active: active.has(def.id) }))
      .sort((a, b) => Number(b.active) - Number(a.active));
  }, [traits, genres, fits]);
  const lineTools = useMemo(() => forSurface("line", genres).filter(fits), [genres, fits]);

  const scene = ann?.scene ?? NEUTRAL_SCENE;

  // ---------- R2: warm the next page while this one is read (annotations always; audio only while listening) ----------
  useEffect(() => {
    if (!page || !book) return;
    const last = page.page + 1 >= page.pages_in_chapter;
    const next = last ? (page.chapter + 1 < book.toc.length ? { chapter: page.chapter + 1, page: 0 } : null) : { chapter: page.chapter, page: page.page + 1 };
    if (!next) return;
    const t = setTimeout(() => {
      fetch(`${API}/books/${id}/page/prefetch?chapter=${next.chapter}&page=${next.page}&position=${position}`, { method: "POST" }).catch(() => {});
      if (speaking) companionApi.castAudio(id, next.chapter, next.page, language).catch(() => {});
    }, 1500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, book, speaking]);

  // ---------- R1: the margin (wisps, ?? marks, the other voice, folds) ----------
  const fold = useFold(id, page?.chapter ?? 0, page?.page ?? 0);
  const studyBook = ["academic", "ideas", "self_help"].includes(traits?.genre?.primary ?? "");
  const [sideVoices, setSideVoices] = useState<Record<number, string>>({});
  useEffect(() => {
    setSideVoices({});
    if (!page || traits?.genre?.primary !== "ideas") return;
    const WHO: Record<string, string> = { opponent: "THE VIEW BEING ANSWERED", quoted_other: "SOMEONE QUOTED" };
    getOtherVoice(id, page.chapter, page.page)
      .then((v) => setSideVoices(Object.fromEntries(v.voices.filter((x) => x.voice && x.voice !== "author").map((x) => [x.passage_start, WHO[x.voice!] ?? "ANOTHER VOICE"]))))
      .catch(() => {});
  }, [id, page, traits]);
  // wisps: at most one a page; fewer for readers who let them pass (the reader model learns from wisp_ignored)
  // RM2: slow, willing readers get up to one ember a page; fast readers, or those who let embers fade,
  // one a chapter and only the strongest kinds
  const sparse = profile ? profile.pace === "fast" || profile.prompt_appetite < 0.35 : false;
  const wisp = useMemo(() => {
    const w = ann?.wisp;
    if (!w || !page) return null;
    if (!sparse) return w;
    if (!["pin_near", "return"].includes(w.kind)) return null;
    const k = `wisped:${id}:${page.chapter}`;
    const seenAt = local.get<string | null>(k, null);
    const here = `${page.page}`;
    if (seenAt && seenAt !== here) return null;
    local.set(k, here);
    return w;
  }, [ann, page, sparse, id]);
  const openWisp = useCallback(
    (w: NonNullable<typeof wisp>) => {
      track(id, "wisp_opened", position, { kind: w.kind });
      const [verb, arg] = (w.action ?? "none").split(":");
      if (verb === "open_presence") {
        const ent = ann?.entities.find((e) => e.id === arg);
        const el = ent && textRef.current?.querySelector<HTMLElement>(`[data-name="${CSS.escape(ent.name)}"]`);
        if (ent && el) setOpenEnt({ entity: ent, el });
      } else if (verb === "jump") {
        jumpTo(Number(arg));
      } else if (verb === "open_word") {
        const def = byId("old_words");
        if (def) setTool({ def, selection: { text: arg, position } });
      } else if (verb === "open_clue") {
        const def = byId("clue_board");
        if (def) setTool({ def });
      } else if (verb === "open_pin") {
        const p = pins.find((x) => x.id === arg);
        if (p) {
          setAskSeed({ q: p.question, n: Date.now() });
          setAskOpen(true);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ann, pins, position, id],
  );
  const markConfused = (start: number) =>
    void studyApi
      .confuse(id, Math.min(start, position))
      .then(() => moments.push({ id: `confused:${start}`, kicker: "MARKED · ??", line: "Noted. This comes back once you've read further, or in Today.", ms: 3200 }))
      .catch(() => moments.push({ id: `confused-err:${start}`, kicker: "COULDN'T MARK", line: "The companion didn't answer. Try again in a moment.", ms: 3200 }));
  const atmosphere = useAtmosphere(ann ? scene : null, speaking);

  // ---------- turning pages ----------
  const turn = useCallback(
    (d: 1 | -1) => {
      if (!page || !book) return;
      setDir(d);
      clearPick();
      const next = page.page + d;
      if (next >= 0 && next < page.pages_in_chapter) setAt({ chapter: page.chapter, page: next });
      else if (d > 0 && page.chapter + 1 < book.toc.length) setAt({ chapter: page.chapter + 1, page: 0 });
      else if (d < 0 && page.chapter > 0) setAt({ chapter: page.chapter - 1, page: Math.max(book.toc[page.chapter - 1].pages - 1, 0) });
    },
    [page, book, clearPick],
  );
  const jumpTo = useCallback(
    (pos: number) => {
      if (!book) return;
      setDir(pos >= position ? 1 : -1);
      target.current = pos;
      setAt(locate(book, pos));
      setAskOpen(false);
    },
    [book, position],
  );
  useEffect(() => {
    jumpRef.current = jumpTo;
  }, [jumpTo]);

  // ---------- listening ----------
  async function listen() {
    if (!page || !book) return;
    if (speaking) return voice.stop();
    setPreparing(true);
    try {
      try {
        const { clips: c } = await companionApi.castAudio(id, page.chapter, page.page, language);
        if (c?.length) {
          clips.current = c;
          voice.play(c.map((x) => x.audio));
          return;
        }
      } catch {}
      clips.current = null;
      const text = page.passages.map((p) => p.sentences.join(" ")).join("\n\n");
      const r = await api.readAloud(text, language, book.language, 1);
      voice.play(r.audios);
    } catch (e) {
      moments.push({ id: `err:${Date.now()}`, kicker: "VOICE · UNAVAILABLE", line: errorText(e, "Couldn't read this page aloud.") });
    } finally {
      setPreparing(false);
    }
  }

  // ---------- pins, seals, ponder ----------
  async function addPin(question: string, pos: number) {
    try {
      const p = await companionApi.pin(id, question, pos || position);
      setFreshPin(p.id);
      setPins((l) => [...l, p]);
      playMoment("discover");
      if (!local.get<boolean>("taught:pin", false)) {
        local.set("taught:pin", true);
        moments.push({ id: "taught-pin", kicker: "PINNED · IN THE MARGIN", line: "Your question is pinned beside the line.", why: "Keep reading. When the book answers it, the pin turns and calls you back." });
      }
    } catch (e) {
      moments.push({ id: `err:${Date.now()}`, kicker: "PIN · FAILED", line: errorText(e, "Couldn't pin that.") });
    }
  }
  async function seal(question: string, guess: string, confidence: number) {
    const env = await companionApi.seal(id, question, guess, confidence / 100, position);
    setEnvelopes((l) => [env, ...l]);
    if (page) local.set(`offered:${id}:${page.chapter}`, true);
    setOffer(null);
    setOfferOwn(null);
  }

  // RM1: light readers get a stop every other chapter; deep readers get a follow-up after answering
  const depth = profile?.depth ?? "medium";
  const ponder = useMemo(
    () => (ann?.ponder && page && !local.get<boolean>(`pondered:${id}:${page.chapter}`, false) && !(depth === "light" && page.chapter % 2 === 1) ? ann.ponder : null),
    [ann, page, id, depth],
  );
  // Living Book pass: never interrupt someone who is listening; the pause waits for the voice to stop
  useEffect(() => {
    if (!ponder || !textRef.current || speaking || preparing) return;
    const el = textRef.current.querySelector(`[data-start="${ponder.passage_start}"]`);
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && e.intersectionRatio > 0.6)
          t ??= setTimeout(() => {
            setPonderOpen(true);
            playMoment("ponder");
          }, 9000); // Living Book pass: let the reader settle into the passage before the book asks (was 2.2 s)
        else if (t) {
          clearTimeout(t);
          t = null;
        }
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (t) clearTimeout(t);
    };
  }, [ponder, page, speaking, preparing]);
  function closePonder(kind: "answer" | "seal" | "skip", text = "") {
    if (!page || !ponder) return;
    local.set(`pondered:${id}:${page.chapter}`, true);
    track(id, kind === "skip" ? "ponder_skip" : "ponder_answer", position, { question: ponder.question, text });
    if (kind === "seal") void seal(ponder.question, text, 60).catch(() => {});
    if (kind !== "skip") local.set(`lastThought:${id}`, { question: ponder.question, text });
    setTimeout(() => setPonderOpen(false), kind === "skip" ? 0 : 2200);
  }

  // where each pin sits in the margin
  const [pinTops, setPinTops] = useState<Record<string, number>>({});
  const pagePins = useMemo(() => (page ? pins.filter((p) => p.position != null && p.position >= page.start && p.position <= position) : []), [pins, page, position]);
  useLayoutEffect(() => {
    const host = textRef.current;
    if (!host || !page) return;
    const t = setTimeout(() => {
      const base = (host.closest("article") as HTMLElement | null)?.getBoundingClientRect().top ?? 0;
      const out: Record<string, number> = {};
      const used: number[] = [];
      for (const p of pagePins) {
        const passage = [...page.passages].reverse().find((x) => x.start <= (p.position ?? 0)) ?? page.passages[0];
        const el = host.querySelector(`[data-start="${passage.start}"]`);
        let top = el ? el.getBoundingClientRect().top - base : 60;
        while (used.some((u) => Math.abs(u - top) < 110)) top += 110;
        used.push(top);
        out[p.id] = top;
      }
      setPinTops(out);
    }, 900);
    return () => clearTimeout(t);
  }, [pagePins, page]);

  // ---------- the dock wakes when you come near the bottom or stop reading ----------
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const move = (e: PointerEvent) => {
      const near = e.clientY > innerHeight - 140;
      setAwake(true);
      clearTimeout(t);
      if (!near) t = setTimeout(() => setAwake(false), 2600);
    };
    addEventListener("pointermove", move);
    t = setTimeout(() => setAwake(false), 3500);
    return () => {
      removeEventListener("pointermove", move);
      clearTimeout(t);
    };
  }, []);

  // keys
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as Element)?.closest?.("input,textarea") || e.metaKey || e.ctrlKey || askOpen || talk || sealOpen || reveal || cmdOpen) return;
      const key = e.key.toLowerCase();
      if (key === "arrowright" || key === "pagedown") turn(1);
      else if (key === "arrowleft" || key === "pageup") turn(-1);
      else if (key === "a") setAskOpen(true);
      else if (key === "t") setTalk({ who: null });
      else if (key === "e") setSealOpen(true);
      else if (key === "b") nav(`/read/${id}/brain`);
      else if (key === "m") atmosphere.toggle();
      else if (key === "l") void listen();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  // ---------- moments: features announce themselves when their time comes ----------
  const nameEl = (n: string) => textRef.current?.querySelector<HTMLElement>(`[data-name="${CSS.escape(n)}"]`) ?? null;

  // someone new walks into your story
  useEffect(() => {
    if (!ann || !page) return;
    const met = local.get<string[]>(`met:${id}`, []);
    const firstTime = met.length === 0;
    const fresh = ann.present.map((p) => p.name).filter((n) => !met.includes(n));
    if (!fresh.length) return;
    local.set(`met:${id}`, [...met, ...fresh]);
    if (firstTime) return; // the opening page introduces the room instead
    const who = fresh[0];
    setFreshPerson(who);
    const t = setTimeout(() => {
      const el = nameEl(who);
      if (el) setReticle({ el, label: "new · " + who });
      moments.push({
        id: `met:${who}`,
        kicker: `NEW PERSON · P-${String((brain?.people.findIndex((p) => p.name === who) ?? 0) + 1).padStart(2, "0")}`,
        line: `${who} walks into your story.`,
        why: "They're in the room now, on the left. They know only what you've read.",
        sound: "discover",
        ms: 6500,
        action: { label: `talk to ${who.split(" ").pop()}`, run: () => setTalk({ who }) },
      });
    }, 1400);
    const u = setTimeout(() => setFreshPerson(null), 9000);
    return () => {
      clearTimeout(t);
      clearTimeout(u);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ann]);

  // a tool becomes useful for the first time in this book (traits says why): introduce it once
  useEffect(() => {
    if (!traits) return;
    const seen = local.get<string[]>(`toolsMet:${id}`, []);
    const fresh = (traits.active ?? []).map((a) => ({ a, def: byId(a.feature) })).filter((x) => x.def && x.def.surface !== "moment" && !seen.includes(x.a.feature));
    if (!fresh.length) return;
    local.set(`toolsMet:${id}`, [...seen, ...fresh.map((x) => x.a.feature)]);
    if (!seen.length && fresh.length > 2) return; // first chapter: don't flood; the desk shows them
    const { a, def } = fresh[0];
    moments.push({
      id: `tool:${a.feature}`,
      kicker: `NEW TOOL · ${def!.title.toUpperCase()}`,
      line: def!.blurb,
      why: a.why ? `Why now: ${a.why}.` : undefined,
      ms: 6500,
      action: { label: "open it", run: () => setTool({ def: def! }) },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traits]);

  // the first time in the room: show what's alive
  useEffect(() => {
    if (!ann || local.get<boolean>("taught:room", false)) return;
    local.set("taught:room", true);
    const t = setTimeout(() => {
      const el = textRef.current?.querySelector<HTMLElement>("[data-name]");
      if (el) setReticle({ el, label: "tap a name" });
      moments.push({ id: "taught-room", kicker: "A tip", line: "Tap any underlined name to see who they are, as of this page.", why: "Select a line to ask about it. Press / for everything else.", ms: 8000 });
    }, 1800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ann]);

  // the scene changes: the room re-lights and the music follows
  const lastPlace = useRef<string>("");
  useEffect(() => {
    const place = ann?.scene.place;
    if (!place) return;
    if (lastPlace.current && lastPlace.current !== place)
      moments.push({ id: `scene:${place}:${page?.chapter}`, kicker: `SCENE · ${(ann!.scene.time && ann!.scene.time !== "unknown" ? ann!.scene.time : "a new place").toUpperCase()}`, line: place, why: ann!.scene.sound?.music ? `The music turns ${ann!.scene.sound.music.mood}.` : undefined, ms: 3800 });
    lastPlace.current = place;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ann?.scene.place]);

  // past the middle of a chapter, the book offers a guess: an envelope flies in
  useEffect(() => {
    if (!page || offer || page.page + 1 < Math.ceil(page.pages_in_chapter * 0.6)) return;
    if (local.get<boolean>(`offered:${id}:${page.chapter}`, false)) return;
    // a reader who lets prompts pass gets fewer of them (every 2nd or 3rd chapter)
    const a = profile?.prompt_appetite ?? 0.6;
    if (page.chapter % (a >= 0.5 ? 1 : a >= 0.3 ? 2 : 3) !== 0) return;
    let off = false;
    const t = setTimeout(() => {
      companionApi
        .suggestEnvelope(id, page.chapter)
        .then((r) => {
          const art = textRef.current?.closest("article");
          // RM5: if the reader is already wondering "will… / does… / who will…", the envelope asks *their* question
          const own = (profile?.open_curiosities ?? []).find((q) => /^\s*(will|does|did|who will|is|are|would|can)\b/i.test(q) && !local.get<string[]>(`ownOffered:${id}`, []).includes(q));
          const question = own ?? r.question;
          if (off || !question || !art) return;
          if (own) local.set(`ownOffered:${id}`, [...local.get<string[]>(`ownOffered:${id}`, []), own]);
          setOffer({ question, rect: art.getBoundingClientRect() });
          if (own) setOfferOwn(own);
          moments.push({
            id: `offer:${page.chapter}`,
            kicker: own ? "ADAPTED · YOUR OWN QUESTION, SEALED" : "THE BOOK OFFERS A GUESS",
            line: own ? `You wondered: “${own}” Guess now; it opens itself when the story answers.` : "Something is about to turn. What do you think happens?",
            why: own ? "Built from what you keep asking (your reader model)." : "Seal your guess in the envelope by the page. It opens itself when the story gets there.",
            ms: 7500,
          });
        })
        .catch(() => {});
    }, 5000);
    return () => {
      off = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  // finishing a chapter: what the Brain learned
  const prevChapter = useRef<number | null>(null);
  useEffect(() => {
    if (!page || !brain) return;
    if (prevChapter.current != null && page.chapter === prevChapter.current + 1 && page.page === 0) {
      const known = local.get<{ p: number; pl: number }>(`brainCount:${id}`, { p: 0, pl: 0 });
      const np = brain.people.length - known.p, npl = brain.places - known.pl;
      moments.push({
        id: `ch:${prevChapter.current}`,
        kicker: `CHAPTER ${prevChapter.current} · COMPLETE`,
        line: np > 0 || npl > 0 ? `The Brain grew: ${np > 0 ? `${np} new ${np === 1 ? "person" : "people"}` : ""}${np > 0 && npl > 0 ? ", " : ""}${npl > 0 ? `${npl} new ${npl === 1 ? "place" : "places"}` : ""}.` : "The Brain has woven in what you just read.",
        why: "See how everyone is connected, only as far as you've read.",
        sound: "arrive",
        ms: 7000,
        action: { label: "open the Brain", run: () => nav(`/read/${id}/brain`) },
      });
    }
    local.set(`brainCount:${id}`, { p: brain.people.length, pl: brain.places });
    prevChapter.current = page.chapter;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.chapter, brain]);

  if (fatal)
    return (
      <div className="grid min-h-dvh place-items-center p-8">
        <Room />
        <div className="max-w-md space-y-4 text-center">
          <ErrorLine>{fatal}</ErrorLine>
          <Link to="/library" className="text-sm text-maroon-3 hover:underline">
            back to the library
          </Link>
        </div>
      </div>
    );

  const commands: Command[] = [
    { id: "listen", label: speaking ? "Stop listening" : "Listen to this page", hint: "voices of the cast", icon: <Headphones size={16} />, keys: "L", run: () => void listen() },
    { id: "talk", label: "Talk to someone you've met", hint: `${people.length} people`, icon: <MessagesSquare size={16} />, keys: "T", run: () => setTalk({ who: null }) },
    { id: "seal", label: "Seal a guess", hint: "opens when the story gets there", icon: <Mail size={16} />, keys: "E", run: () => setSealOpen(true) },
    { id: "brain", label: "Open the Book Brain", hint: "people · places · threads", icon: <Brain size={16} />, keys: "B", run: () => nav(`/read/${id}/brain`) },
    { id: "settings", label: "Settings", hint: "language · voices · help · sound", icon: <Settings2 size={16} />, run: () => setSettingsOpen(true) },
    { id: "sound", label: atmosphere.on ? "Quiet the room" : "Bring back the room's sound", hint: scene.sound?.music?.mood ?? "", icon: <Music2 size={16} />, keys: "M", run: atmosphere.toggle },
  ];
  const momentProps: MP = { bookId: id, book, position, chapter: page?.chapter ?? 0, page: page?.page ?? 0, language, onJump: jumpTo, onClose: () => {} };
  const chapterProgress = page ? (page.page + 1) / Math.max(page.pages_in_chapter, 1) : 0;
  const lastPage = page && page.page + 1 === page.pages_in_chapter;

  return (
    <div className="relative min-h-dvh">
      <Room focus pulse={moments.pulse} light={ann ? { intensity: scene.light?.intensity, label: `${scene.light?.label ?? ""} ${scene.mood ?? ""}`, time: scene.time, weather: scene.weather } : undefined} />

      {/* top line */}
      <motion.header animate={{ opacity: awake ? 1 : 0.25, y: awake ? 0 : -6 }} transition={softSpring} className="fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/library" className="rounded-full p-1.5 text-ivory-3 transition hover:bg-white/5 hover:text-ivory" aria-label="Back to the library">
            <ArrowLeft size={17} />
          </Link>
          <span className="truncate font-serif text-[17px] text-ivory-2 italic">{book?.title}</span>
          {page && <span className="hidden truncate text-xs text-ivory-3 sm:inline">{cleanTitle(page.chapter_title)}</span>}
        </div>
        <div className="flex items-center gap-4">
          {ann && scene.place && <span className="hidden text-xs text-ivory-3 md:inline">{scene.place}</span>}
          {page && <span className="hidden text-xs text-ivory-3 tabular-nums sm:inline">{page.pages_in_chapter - page.page - 1 > 0 ? `${page.pages_in_chapter - page.page - 1} pages to the chapter's end` : "last page of the chapter"}</span>}
          <motion.button whileTap={{ rotate: 90 }} onClick={toggleMode} className="flex items-center gap-1.5 rounded-full px-2 py-1.5 text-xs text-ivory-3 hover:bg-white/5 hover:text-ivory" aria-label={`Reading mode: ${MODE_LABEL[mode]}. Switch`} title="Night, paper or sepia">
            <ModeIcon mode={mode} size={15} />
            <span className="hidden sm:inline">{MODE_LABEL[mode]}</span>
          </motion.button>
        </div>
      </motion.header>
      {/* the silk ribbon: progress to the chapter's end */}
      <div className="fixed top-0 left-1/2 z-30 h-[3px] w-[min(44rem,92vw)] -translate-x-1/2 overflow-hidden rounded-b-full bg-white/[0.05]">
        <motion.div className="h-full bg-gradient-to-r from-maroon to-maroon-3" animate={{ width: `${chapterProgress * 100}%` }} transition={softSpring} />
      </div>

      <Dossiers present={(ann?.present ?? []).map((p) => p.name)} people={brain?.people ?? []} events={brain?.events ?? []} chapter={page?.chapter ?? 0} speaking={speaking ? speaker : null} fresh={freshPerson} favourites={profile?.favourite_people ?? []} onTalk={(n) => setTalk({ who: n })} />
      <Desk pins={pins} envelopes={envelopes} threads={threads} onJump={jumpTo} onOpenEnvelope={setReveal} tools={deskTools} onTool={(def) => setTool({ def })} />

      <div className="mx-auto w-full max-w-[44rem] px-3 pt-20 pb-40 sm:px-6">
        {pageErr ? (
          <ErrorLine onRetry={() => at && setAt({ ...at })}>{pageErr}</ErrorLine>
        ) : !page ? (
          <div className="rounded-[22px] bg-leaf px-14 py-16">
            <Ink label="opening the book…" />
          </div>
        ) : (
          <Leaf page={page} dir={dir} onTurn={turn}>
            {page.page === 0 && (
              <ChapterOpening
                title={page.chapter_title}
                book={book}
                chapter={page.chapter}
                active={traits?.active ?? []}
                listening={speaking}
                preparing={preparing}
                onListen={() => void listen()}
                onTool={(fid) => {
                  const def = byId(fid);
                  if (def && def.surface !== "moment") setTool({ def });
                }}
              />
            )}
            {arrivalShown && (arrival.first ? Moments.opening : arrival.awayMs > 6 * 3600e3 ? Moments.previously : null) && (
              <InPage onClose={() => setArrivalShown(false)}>
                {arrival.first && Moments.opening ? (
                  <Moments.opening {...momentProps} onClose={() => setArrivalShown(false)} />
                ) : Moments.previously ? (
                  <>
                    <Adapted
                      book={id}
                      what={arrival.awayMs < 864e5 ? "just your last line" : arrival.awayMs < 3 * 864e5 ? "a short recap" : "the full recap"}
                      why={arrival.awayMs < 864e5 ? "You were here earlier today." : `You've been away ${Math.round(arrival.awayMs / 864e5)} days.`}
                      className="mb-3"
                    />
                    <Moments.previously {...momentProps} awayMs={arrival.awayMs} onClose={() => setArrivalShown(false)} />
                  </>
                ) : null}
              </InPage>
            )}
            <LivingText
              ref={textRef}
              page={page}
              entities={ann?.entities ?? []}
              ponder={ponder}
              dimAfter={ponderOpen}
              speaking={speaking ? speaker : null}
              voicing={speaking && voicedIdx.length ? { starts: voicedIdx.map((k) => page.passages[k]?.start).filter((x): x is number => x != null), who: speaker } : null}
              calling={impressions.filter((m) => m.revisit && !m.revisited).map((m) => m.character)}
              onName={(entity, el) => setOpenEnt((c) => (c?.entity.id === entity.id ? null : { entity, el }))}
              side={sideVoices}
              wrap={fold.data?.enabled ? (start, node) => <FoldablePassage fold={fold.get(start)}>{node}</FoldablePassage> : undefined}
              margin={(start) => (
                <>
                  {wisp && wisp.anchor_passage === start && <WispEmber key={`${page.chapter}:${page.page}`} wisp={wisp} note={sparse ? (profile?.pace === "fast" ? "ONE EMBER A CHAPTER · YOU READ FAST" : "ONE EMBER A CHAPTER · YOU LET THEM PASS") : undefined} onOpen={openWisp} onIgnore={() => track(id, "wisp_ignored", position, { kind: wisp.kind })} />}
                  {studyBook && <QueryMark onMark={() => markConfused(start)} />}
                </>
              )}
              lang={language}
            />
            {lastPage && <ChapterEnd book={book} page={page} genre={traits?.genre?.primary ?? null} sittingMs={Date.now() - arrival.at} props={momentProps} />}
            {lastPage && (
              <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} onClick={() => turn(1)} className="group mx-auto mt-14 flex items-center gap-3 text-ivory-3 hover:text-ivory">
                <span className="h-px w-10 bg-gradient-to-r from-transparent to-maroon-3 transition-all group-hover:w-16" />
                <span className="font-serif italic">end of the chapter</span>
                <ChevronRight size={15} />
                <span className="h-px w-10 bg-gradient-to-l from-transparent to-maroon-3 transition-all group-hover:w-16" />
              </motion.button>
            )}
            <MarginPins pins={pagePins} tops={pinTops} fresh={freshPin} onJump={jumpTo} />
          </Leaf>
        )}
      </div>

      {/* the dock (Living Book pass): one quiet line at the bottom. Left: listen, and who is speaking in
          their colour. Centre: Saarthak's "Ask the book…" pill (CommandLine). Right: where you are, and the Brain. */}
      <motion.div animate={{ opacity: awake || speaking || preparing ? 1 : 0.4 }} transition={softSpring} className="fixed bottom-5 left-4 z-30 flex items-center gap-2 sm:left-6">
        <button
          onClick={() => void listen()}
          className={cx(
            "flex h-10 items-center gap-2 rounded-full border px-3.5 text-sm font-medium backdrop-blur-xl transition",
            speaking ? "border-maroon-3/50 bg-maroon/15 text-maroon-3" : "border-line-2 bg-room-2/80 text-ivory-2 hover:border-maroon-3/40 hover:text-ivory",
          )}
          aria-label={speaking ? "Stop listening" : "Listen to this page"}
        >
          {speaking ? <Pause size={15} /> : <HeadphonesIcon size={15} />}
          <span className="hidden sm:inline">{speaking ? "Pause" : preparing ? "Finding voices…" : "Listen"}</span>
        </button>
        <AnimatePresence>
          {speaking && speaker && (
            <motion.span
              key={speaker}
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              className="hidden items-center gap-2 rounded-full border border-line bg-room-2/80 px-3 py-2 text-[13px] text-ivory-2 backdrop-blur-xl md:flex"
            >
              <span className="h-2 w-2 rounded-full" style={{ background: whoColor(speaker) ?? "var(--ivory-3)" }} />
              <span style={{ color: whoColor(speaker) ?? undefined }}>{/^narrator$/i.test(speaker) ? "Narrator" : speaker}</span>
              <span className="text-ivory-3">speaking</span>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
      <motion.div animate={{ opacity: awake ? 1 : 0.4 }} transition={softSpring} className="fixed right-4 bottom-5 z-30 flex items-center gap-2 sm:right-6">
        {page && (
          <span className="hidden text-[13px] text-ivory-3 tabular-nums lg:inline">
            Page {page.page + 1} of {page.pages_in_chapter}
          </span>
        )}
        <button
          onClick={() => nav(`/read/${id}/brain`)}
          className="flex h-10 items-center gap-2 rounded-full border border-line-2 bg-room-2/80 px-3.5 text-sm text-ivory-2 backdrop-blur-xl transition hover:border-maroon-3/40 hover:text-ivory"
          aria-label="Open the Book Brain"
        >
          <Brain size={15} />
          <span className="hidden sm:inline">{brain?.people.length ? `${brain.people.length} people so far` : "Book Brain"}</span>
        </button>
      </motion.div>

      <CommandLine
        open={cmdOpen}
        setOpen={setCmdOpen}
        commands={commands}
        extra={(q) =>
          search(q, genres)
            .filter((d) => d.surface !== "moment")
            .map((d) => ({ id: `f:${d.id}`, label: d.title, hint: d.blurb, icon: <d.icon size={16} />, run: () => (d.surface === "settings" ? setSettingsOpen(true) : setTool({ def: d })) }))
        } language={language} awake={awake} onAsk={(q) => { setAskSeed({ q, n: Date.now() }); setAskOpen(true); }} />

      <MomentCaption moment={moments.current} onDismiss={moments.dismiss} />
      {reticle && <Reticle target={reticle.el} label={reticle.label} onDone={() => setReticle(null)} hold={3200} />}
      <ArrivingEnvelope
        anchor={offer?.rect ?? null}
        question={offer?.question ?? null}
        onOpen={() => {
          setSealOpen(true);
        }}
        onExpire={() => {
          if (page) local.set(`offered:${id}:${page.chapter}`, true);
          setOffer(null);
        }}
      />

      <SelectionBar
        picked={picked}
        onClose={clearPick}
        onAsk={(q) => {
          setAskSeed({ q, n: Date.now() });
          setAskOpen(true);
        }}
        onExplain={(t) => {
          setAskSeed({ q: `What does “${t.slice(0, 120)}” mean here?`, n: Date.now() });
          setAskOpen(true);
        }}
        onPin={(q, pos) => void addPin(q, pos)}
        lineTools={lineTools}
        onLineTool={(def, pk) => setTool({ def, selection: { text: pk.text, position: pk.position } })}
      />
      <FeatureSheet
        def={tool?.def ?? null}
        onClose={() => setTool(null)}
        props={{ bookId: id, book, position, chapter: page?.chapter ?? 0, page: page?.page ?? 0, language, onJump: jumpTo, selection: tool?.selection }}
      />
      <Panel open={settingsOpen} onClose={() => setSettingsOpen(false)} kicker="settings · this book and you" title="Make it yours" width="min(480px, 100vw)">
        {SettingsSheet && (
          <SettingsSheet bookId={id} onClose={() => setSettingsOpen(false)}>
            {Narrator && <Narrator {...momentProps} onClose={() => setSettingsOpen(false)} />}
          </SettingsSheet>
        )}
      </Panel>

      <PresenceCard
        entity={openEnt?.entity ?? null}
        anchor={openEnt?.el ?? null}
        bookId={id}
        position={position}
        impression={openEnt ? (impressions.find((m) => same(m.character, openEnt.entity.name)) ?? null) : null}
        onImpression={() => getImpressions(id, position).then((r) => setImpressions(r.impressions)).catch(() => {})}
        onClose={() => setOpenEnt(null)}
        onTalk={(n) => {
          setOpenEnt(null);
          setTalk({ who: n });
        }}
        onAsk={(q) => {
          setOpenEnt(null);
          setAskSeed({ q, n: Date.now() });
          setAskOpen(true);
        }}
        onPin={(q) => void addPin(q, position)}
        yours={
          openEnt
            ? (() => {
                const n = openEnt.entity.name.toLowerCase();
                const short = n.split(" ").slice(-1)[0];
                const has = (t: string) => t.toLowerCase().includes(n) || (short.length > 3 && t.toLowerCase().includes(short));
                return { pins: pins.filter((p) => has(p.question)), guesses: envelopes.filter((e) => has(`${e.question} ${e.guess}`)) };
              })()
            : undefined
        }
      />

      <AnimatePresence>
        {offer && offerOwn && (
          <motion.div initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="fixed top-16 left-1/2 z-40 -translate-x-1/2">
            <Adapted book={id} what="your own question, sealed" why={`You keep asking: “${offerOwn}”`} hold={9000} />
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>{ponderOpen && ponder && <PonderCard key={ponder.passage_start} ponder={ponder} language={language} depth={depth} bookId={id} onAnswer={(t) => closePonder("answer", t)} onSeal={(t) => closePonder("seal", t)} onSkip={() => closePonder("skip")} />}</AnimatePresence>

      <AskPanel open={askOpen} onClose={() => setAskOpen(false)} bookId={id} position={position} language={language} seed={askSeed} onGoTo={jumpTo} onPinned={() => void refreshPins(position, false)} />
      <TalkStage
        who={talk?.who ?? null}
        people={talk ? stagePeople : []}
        curiosities={profile?.open_curiosities ?? []}
        favourites={profile?.favourite_people ?? []}
        onPick={(n) => setTalk({ who: n })}
        onClose={() => {
          local.set("talkedOnce", true);
          setTalk(null);
          voice.stop();
          readerApi.profile(id).then(setProfile).catch(() => {});
        }}
        bookId={id}
        position={position}
        language={language}
        voice={voice}
        speaking={speaking}
      />
      <SealComposer open={sealOpen} bookId={id} chapter={page?.chapter ?? 0} seed={offer?.question} onClose={() => setSealOpen(false)} onSeal={seal} />
      <EnvelopeReveal envelope={reveal} onClose={() => setReveal(null)} />

    </div>
  );
}

function same(a: string, b: string) {
  const n = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, "").trim();
  return n(a) === n(b) || n(a).endsWith(n(b)) || n(b).endsWith(n(a));
}

/** A moment that lives inside the page (PRD 7.13 IM1): a quiet card between the lines, never over them. */
function InPage({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  return (
    <motion.aside initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={softSpring} className="relative my-8 rounded-2xl border border-line-2 bg-white/[0.025] p-5 font-sans [[data-mode=light]_&]:bg-black/[0.03]">
      {onClose && (
        <button onClick={onClose} className="absolute top-3 right-4 text-xs text-ivory-3 hover:text-ivory">
          Later
        </button>
      )}
      {children}
    </motion.aside>
  );
}

/**
 * The end of a chapter is the breath (PRD F5): at most one moment, chosen in order: the end of the book,
 * a reveal you had pegged, an echo, a decision (life stories), then a cliff choice or a wrap-up after a
 * long sitting. Each component decides on its own whether it has something; empty ones render nothing.
 */
function ChapterEnd({ book, page, genre, sittingMs, props }: { book: BookContents | null; page: Page; genre: string | null; sittingMs: number; props: import("@/features/types").FeatureProps }) {
  const lastChapter = book ? page.chapter >= book.toc.length - 1 : false;
  const pick = lastChapter && Moments.ending ? Moments.ending : genre === "life_history" && Moments.decision ? Moments.decision : Moments.echo ?? Moments.reveal;
  const second = sittingMs > 10 * 60e3 ? Moments.wrapup : Moments.cliff;
  if (!pick && !second) return null;
  return (
    <div className="space-y-4">
      {pick && (
        <InPage>
          {(() => {
            const P = pick;
            return <P {...props} />;
          })()}
        </InPage>
      )}
      {!lastChapter && Moments.reveal && pick !== Moments.reveal && (
        (() => {
          const R = Moments.reveal!;
          return <R {...props} />;
        })()
      )}
      {second && (
        <InPage>
          {(() => {
            const S = second as React.ComponentType<import("@/features/types").FeatureProps & { sittingMinutes?: number }>;
            return <S {...props} sittingMinutes={Math.round(sittingMs / 60e3)} />;
          })()}
        </InPage>
      )}
    </div>
  );
}

/** "CHAPTER I.]" → "Chapter I": scanned-edition brackets and shouting capitals go; the words stay. */
function cleanTitle(t: string) {
  const s = t.replace(/[\s.\]\[]+$/g, "").replace(/^[\s[]+/, "").trim();
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/(^|\s)(\S)/g, (_m, sp: string, c: string) => sp + c.toUpperCase()).replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii|Ix|Xi|Xii|Xiii|Xiv|Xv|Xvi|Xvii|Xviii|Xix|Xx)\b/g, (r) => r.toUpperCase());
}

/**
 * The chapter's first page (Living Book pass, Sid). The title, then one quiet line saying what the
 * book noticed about this chapter and what it switched on (Saarthak's traits.active[].why, decided
 * by Prism: PRD 5.3), each one tappable. When the chapter is dialogue-heavy, the invitation to hear
 * it with the full cast sits right here instead of behind a keyboard shortcut.
 */
function ChapterOpening({
  title,
  book,
  chapter,
  active,
  listening,
  preparing,
  onListen,
  onTool,
}: {
  title: string;
  book: BookContents | null;
  chapter: number;
  active: { feature: string; label?: string; why?: string }[];
  listening: boolean;
  preparing: boolean;
  onListen: () => void;
  onTool: (feature: string) => void;
}) {
  const cast = active.some((a) => a.feature === "full_cast");
  const notes = active.filter((a) => a.why).slice(0, 3);
  const total = book?.toc.length ?? 0;
  return (
    <header className="mb-12 text-center">
      {total > 1 && <p className="mb-3 font-sans text-[13px] text-ivory-3 tabular-nums">{chapter} of {total - 1}</p>}
      <motion.h1
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        className="font-serif text-[2.4rem] leading-tight font-medium text-balance text-ivory sm:text-[2.9rem]"
      >
        {cleanTitle(title)}
      </motion.h1>
      {(notes.length > 0 || cast) && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 0.8 }} className="mx-auto mt-6 max-w-[30rem] space-y-4">
          {notes.length > 0 && (
            <ul className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-2 font-sans text-[13px] text-ivory-2">
              <li aria-hidden className="text-maroon-3">
                <Sparkles size={13} />
              </li>
              {notes.map((n, i) => (
                <li key={n.feature} className="flex items-center gap-1.5">
                  <button onClick={() => onTool(n.feature)} className="rounded-md underline decoration-line-2 underline-offset-4 transition hover:text-ivory hover:decoration-maroon-3" title={n.label}>
                    {n.why}
                  </button>
                  {i < notes.length - 1 && <span aria-hidden className="text-ivory-3">·</span>}
                </li>
              ))}
            </ul>
          )}
          {cast && !listening && (
            <button
              onClick={onListen}
              className="inline-flex items-center gap-2 rounded-full bg-maroon px-5 py-2.5 font-sans text-sm font-medium text-[#fffaf0] shadow-[0_10px_30px_-12px_rgba(var(--glow-deep),0.8)] transition hover:bg-maroon-2"
            >
              <HeadphonesIcon size={15} />
              {preparing ? "Finding everyone's voice…" : "Hear this chapter with the full cast"}
            </button>
          )}
        </motion.div>
      )}
    </header>
  );
}
