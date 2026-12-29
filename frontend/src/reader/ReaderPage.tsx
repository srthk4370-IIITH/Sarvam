import { motion } from "motion/react";
import { ArrowLeft, ChevronRight, Headphones as HeadphonesIcon, Sparkles, ListOrdered } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { API, api, companionApi, errorText, streamCast, type BookContents, type Envelope, type Page, type Pin } from "@/lib/api";
import { livingApi, readerApi, track, NEUTRAL_SCENE, type Annotations, type Entity, type ReaderProfile } from "@/lib/api-living";
import { fictionApi, type Relations } from "@/lib/api-fiction";
import { getImpressions, type Impression } from "@/lib/api-genre";
import { worldApi, type ChapterTraits } from "@/lib/api-world";
import * as registry from "@/features/registry";
import { byId, forSurface, named, search } from "@/features/registry";
import { FeatureSheet } from "@/features/Host";
import type { FeatureDef } from "@/features/types";
import { Settings2 } from "lucide-react";
import { local } from "@/lib/local";
import { swr } from "@/lib/cache";
import { freshPage, heldPage, openPage, warmPages } from "@/lib/pages";
import { youApi } from "@/lib/api-you";
import { moment as playMoment } from "@/lib/sound";
import { whoColor } from "@/ui/who";
import { NowPlayingBar, player, usePlayer, type Drifted } from "@/player";
import { toggleFavourite, useFavourites } from "@/foryou/favStore";
import { BottomBar } from "./bar/BottomBar";
import { AaMenu } from "./bar/AaMenu";
import { bookStyle, READING, usePref, type ReadingPrefs } from "./bar/prefs";
import { locate, threadsFrom, type LooseThread } from "@/lib/threads";
import { seedWho } from "@/ui/who";
import { Room } from "@/ui/Room";
import { StillThinking } from "@/ui/Slow";
import { BookEndRitual, ChapterEndFlow, MomentsLayer } from "@/moments";
import { Nudges } from "@/moments/NudgePopup";
import { newScreen } from "@/moments/stage";
import { settle, type Nudge } from "@/moments/nudges";
import { LoadingTip } from "@/moments/Tip";
import { Spotlight, tourDone, type TourStep } from "@/tour/Tour";
import { useT } from "@/i18n";
import { hardWords } from "./hardWords";
import { BrainCounter } from "@/brain/BrainCounter";
import { BrainReveal } from "@/brain/BrainReveal";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { NotedChip } from "@/memory/NotedChip";
import { ErrorLine, Panel, softSpring } from "@/ui/kit";
import { useReadingTracker } from "@/features/you";
import { FoldablePassage, useFold } from "@/features/reading";
import { getOtherVoice } from "@/lib/api-genre";
import { studyApi } from "@/lib/api-study";
import { WispEmber, QueryMark } from "./Margin";
import { Adapted } from "@/ui/Adapted";
import { saveCoverState } from "@/ui/Cover";
import { fetchScore, score, type Score } from "@/lib/score";
import { VoiceAgent, setAgentContext, takePendingStep, type AgentStep } from "@/ui/VoiceAgent";
import { CmdIcons, CommandLine, type Command } from "./CommandLine";
import { GuideSheet, NextOnPath } from "@/guide/Guide";
import { Dossiers, type PersonMeta } from "./Dossiers";
import { MomentCaption, useMoments } from "./Moments";
import { AskPanel, TalkStage } from "./Conversations";
import { EnvelopeReveal, SealComposer } from "./Envelope";
import { Leaf, LivingText } from "./Leaf";
import { Cameo, PresenceCard } from "./People";
import { MarginPins } from "./Pins";
import { DEMO_TOOLS, LOCKS, lock } from "@/auth/demo";
import { demoSession } from "@/social/auth";
import { Desk, SelectionBar, useSelection, type Picked } from "./Tools";
import { useAtmosphere } from "./useAtmosphere";
import { CallScreen } from "./Call";
import { CategoryChip } from "@/ui/Category";
import { VoiceList } from "./VoiceSwap";
import { a11y } from "@/features/you/a11y";
import { FriendEmbers, LinesAhead, ParagraphBubble, ParagraphPanel, ReadingNow, SendLineSheet, usePageSocial, type LineToSend } from "@/social/reader";
import { SpoilerSettings } from "@/social/Spoilers";
import { workIdFor } from "@/social/common";

const { Headphones, MessagesSquare, Mail, Brain, Music2 } = CmdIcons;

/** IM5: moment lines vary, built from the scene and the reader's own trail, never one template. */
function pick<T>(seed: string, options: T[]): T {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) | 0;
  return options[Math.abs(h) % options.length];
}

const saveCliff = named<never>("saveCliff") as unknown as ((bookId: string, position: number) => void) | null;
const SettingsSheet = named<{ bookId?: string; onClose: () => void; children?: ReactNode }>("SettingsSheet");
const Narrator = byId("narrator_audition")?.component ?? null;
type MP = import("@/features/types").FeatureProps;
const Moments = {
  previously: named<MP & { awayMs: number }>("PreviouslyMoment"),
};

const ExamToggle = named("ExamToggle");
const OfflineTonightChip = named("OfflineTonightChip");
const HELPER_TOUR: TourStep[] = [
  { target: () => document.querySelector(".book button[data-name]"), kicker: "1 · NAMES", title: "Who is this again?", body: "Tap an underlined name. You only hear what you have already read." },
  { target: () => document.querySelector(".book button[data-word]"), kicker: "2 · WORDS", title: "A hard word?", body: "Tap a dotted word for its meaning here, in your language too." },
  { target: () => document.querySelector("[data-listen-here]"), kicker: "3 · LISTEN", title: "Rather hear it?", body: "A different voice for each character." },
  { target: () => Array.from(document.querySelectorAll("[data-bottom-bar] button")).find((b) => b.textContent?.includes("Ask")) ?? null, kicker: "4 · ASK", title: "Wondering something?", body: "Ask the book. It never tells you what is ahead." },
];
const ASKS_INPUT = new Set(["forecasts", "hot_seat", "suspects", "clue_board", "world_rules", "decision_points", "interview_at_age", "debate_author", "steelman", "teach_kid", "guess_next_step", "heard_it", "storyteller", "try_it", "my_rulebook"]);
const PEOPLE_GENRES = ["fiction", "children", "poetry_plays"];

// without an account, these open the lock sheet in place of what they'd do
const lockTalk = (v: unknown) => void (v && lock(LOCKS.talk));
const lockPredict = (v: unknown) => void (v && lock(LOCKS.predict));
const lockSettings = (v: unknown) => void (v && lock(LOCKS.settings));

export function ReaderPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const moments = useMoments();
  const favourites = useFavourites();

  const [book, setBook] = useState<BookContents | null>(null);
  const [fatal, setFatal] = useState("");
  const [guideOpen, setGuideOpen] = useState(false);
  const [back, setBack] = useState<number | null>(null);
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
  const [toolsOpen, setToolsOpen] = useState(false);
  // one colour per person for good: names are numbered in the order first seen, and remembered
  const keepWho = useCallback(
    (names: string[]) => {
      const all = [...new Set([...local.get<string[]>(`who:${id}`, []), ...names])];
      local.set(`who:${id}`, all);
      seedWho(all);
    },
    [id],
  );
  const [aaOpen, setAaOpen] = useState(false);
  const [sealSeed, setSealSeed] = useState<string>();
  const [drifted, setDrifted] = useState<Drifted | null>(() => {
    const d = local.get<Drifted | null>("drifted", null);
    return d?.bookId === id ? d : null;
  });
  const [readingPrefs] = usePref<ReadingPrefs>("reading-prefs", READING);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [profile, setProfile] = useState<ReaderProfile | null>(null);
  const [rel, setRel] = useState<Relations | null>(null);
  const [traits, setTraits] = useState<ChapterTraits | null>(null);
  type OpenTool = { def: FeatureDef; selection?: { text: string; position: number } } | null;
  const [tool, setToolRaw] = useState<OpenTool>(null);
  const setTool = useCallback((v: OpenTool) => {
    if (v && demoSession() && !DEMO_TOOLS.has(v.def.id)) return lock({ title: v.def.title, line: v.def.blurb });
    if (v) settle(v.def.id);
    setToolRaw(v);
  }, []);
  const [settingsOpen, setSettingsRaw] = useState(false);
  const setSettingsOpen: typeof setSettingsRaw = demoSession() ? lockSettings : setSettingsRaw;
  const [arrival] = useState(() => {
    const spot = local.spot(id);
    return { first: !spot, awayMs: spot ? Date.now() - spot.at : 0, at: Date.now() };
  });
  const [arrivalShown, setArrivalShown] = useState(true);
  const [brainReveal, setBrainReveal] = useState(false);
  const [bookEndDone, setBookEndDone] = useState(false);
  // pages shown in this visit; 0 only on the very first page of a book never opened before
  const [pageIndex, setPageIndex] = useState(0);
  const shownKey = page ? `${page.chapter}:${page.page}` : "";
  const firstKey = useRef("");
  useEffect(() => newScreen(), [shownKey]);
  useEffect(() => {
    if (!shownKey) return;
    if (!firstKey.current) {
      firstKey.current = shownKey;
      setPageIndex(arrival.first ? 0 : 1);
    } else if (shownKey !== firstKey.current) setPageIndex((i) => i + 1);
  }, [shownKey, arrival.first]);
  // calm start: nothing offers itself until the reader has turned a page this visit
  const turned = pageIndex > (arrival.first ? 0 : 1);
  useEffect(() => {
    if (turned) local.set("turned-once", true);
  }, [turned]);
  const [openEnt, setOpenEnt] = useState<{ entity: Entity; el: HTMLElement } | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  // one panel on the right at a time: opening a tool closes the margin answer
  useEffect(() => {
    if (tool) setAskOpen(false);
  }, [tool]);
  const [askSeed, setAskSeed] = useState<{ q: string; n: number } | null>(null);
  const demo = !!demoSession();
  const [talk, setTalkRaw] = useState<{ who: string | null } | null>(null);
  const [calling, setCallingRaw] = useState<string | null>(null);
  const [sealOpen, setSealOpenRaw] = useState(false);
  const setTalk: typeof setTalkRaw = demo ? lockTalk : setTalkRaw;
  const setCalling: typeof setCallingRaw = demo ? lockTalk : setCallingRaw;
  const setSealOpen: typeof setSealOpenRaw = demo ? lockPredict : setSealOpenRaw;
  const [awake, setAwake] = useState(true);

  // voice
  const voice = player.queue;
  const np = usePlayer();
  const speaking = np.playing && np.meta.bookId === id;
  const speaker = speaking ? np.speaker : null;
  const clipIdx = np.clipIndex;
  const preparing = np.preparing;
  const following = useRef(false);
  const autoTurn = useRef<(() => void) | null>(null);
  const streamAbort = useRef<AbortController | null>(null);
  useEffect(() => {
    const off = voice.listen((on) => {
      if (!on && saveCliff && posRef.current) saveCliff(id, posRef.current);
    });
    // IM3: listening follows the book: at the end of the page's audio, the page turns and reading goes on
    voice.onEnd = () => {
      if (following.current && !player.slept && player.clips.length) autoTurn.current?.();
    };
    // back in a book that is still being read aloud: pages keep turning with it
    if (player.state.playing && player.state.meta.bookId === id && player.state.meta.pageKey) following.current = true;
    // leaving the book keeps the audio playing (the now-playing bar goes with you)
    return () => {
      off();
      voice.onEnd = () => {};
    };
  }, [voice, id]);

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
        else {
          // nothing saved on this device: the account may know where they stopped (another phone or laptop)
          const start = { chapter: b.toc.length > 1 ? 1 : 0, page: 0 };
          youApi
            .stats()
            .then((s) => {
              const pos = s.books.find((x) => x.book_id === id)?.position ?? 0;
              setAt(pos > 0 ? locate(b, pos) : start);
            })
            .catch(() => setAt(start));
        }
        const t = params.get("talk");
        if (t) setTalk({ who: t });
        const c = params.get("call");
        if (c) setCalling(c);
      })
      .catch((e) => setFatal(errorText(e, "Couldn't open this book.")));
  }, [id, params]);

  // a layout effect: a page already in memory is on screen in the same frame
  useLayoutEffect(() => {
    if (!at) return;
    let off = false;
    // coming back to the page that is already being read aloud keeps it playing
    if (player.state.meta.pageKey !== `${id}:${at.chapter}:${at.page}`) {
      voice.stop();
      streamAbort.current?.abort();
    }
    setPageErr("");
    const show = (p: Page) => {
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
      };
    const held = heldPage(id, at.chapter, at.page);
    if (held) {
      show(held);
      // and tell the server they are here (this is what counts as reading), taking any correction
      freshPage(id, at.chapter, at.page)
        .then((p) => !off && setPage((now) => (now?.chapter === p.chapter && now.page === p.page && JSON.stringify(now) !== JSON.stringify(p) ? p : now)))
        .catch(() => {});
    } else
      openPage(id, at.chapter, at.page)
        .then(show)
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
  useReadingTracker(page && !demo ? id : null, position, (r) => {
    if (r.events.includes("goal_met")) moments.push({ id: `goal:${new Date().toDateString()}`, kicker: "TODAY'S GOAL · MET", line: `${r.today.minutes} minutes today. That counts.`, sound: "answer", ms: 5000 });
    if (r.events.includes("freeze_earned")) moments.push({ id: `freeze:${Date.now()}`, kicker: "SKIP DAY · EARNED", line: "Reading earned you a day off when life gets in the way.", ms: 5000 });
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
    setAnn((a) => a && { ...a, wisp: null, ponder: null }); // the last page's offers don't belong to this one
    window.scrollTo(0, 0); // every new page starts at its top
    livingApi
      .annotations(id, page, position)
      .then((a) => {
        if (off) return;
        keepWho(a.entities.filter((e) => e.kind !== "place").map((e) => e.name));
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
        keepWho(v.people.map((p) => p.name));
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
    return swr(`traits:${id}:${page.chapter}`, () => worldApi.traits(id, page.chapter), (t) => setTraits({ ...t, active: t.active?.map((a) => ({ ...a, feature: registry.toolId(a.feature) })) }));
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

  const genre = traits?.genre?.primary ?? null;
  // people widgets only where there are people to follow
  const hasPeople = !!genre && PEOPLE_GENRES.includes(genre);
  const kids = genre === "children";
  const [ownBooks, setOwnBooks] = useState(0);
  useEffect(() => {
    api.books().then((all) => setOwnBooks(all.filter((b) => (b as { mine?: boolean }).mine).length)).catch(() => {});
  }, [id]);
  // which tools this book (and this chapter, and this reader) calls for
  const genres = useMemo(() => [traits?.genre?.primary, traits?.genre?.secondary], [traits]);
  // sub-genre gate: mystery tools only for mysteries, codex for fantasy, classics tools for classics, epics tools only when the book calls for them
  const fits = useCallback(
    (def: FeatureDef) => {
      const g = traits?.genre;
      const kw = def.keywords ?? [];
      // tools that set one book beside another need a second book of the reader's own
      if ((def.id === "thinkers_table" || def.id === "library_links") && ownBooks < 2) return false;
      if ((traits?.active ?? []).some((a) => a.feature === def.id)) return true;
      if (kw.includes("mystery")) return g?.subgenre === "mystery_thriller";
      if (kw.includes("fantasy")) return g?.subgenre === "fantasy_scifi";
      if (kw.includes("romance")) return g?.subgenre === "romance_drama";
      if (kw.includes("classic")) return !!g?.classic;
      if (kw.includes("epic") || kw.includes("myth")) return false;
      return true;
    },
    [traits, ownBooks],
  );
  const deskTools = useMemo(() => {
    const active = new Map((traits?.active ?? []).map((a) => [a.feature, a.why]));
    return [...forSurface("desk", genres), ...forSurface("line", genres).filter((d) => d.id === "research_behind")]
      .filter(fits)
      .map((def) => ({ def, why: active.get(def.id), active: active.has(def.id) }))
      .sort((a, b) => Number(b.active) - Number(a.active));
  }, [traits, genres, fits]);
  // without an account the two that work are offered for every kind of book
  const lineTools = useMemo(() => {
    const own = forSurface("line", genres).filter(fits);
    const always = demo ? ["old_words", "background"].map(byId).filter((d): d is FeatureDef => !!d && !own.includes(d)) : [];
    return [...always, ...own];
  }, [genres, fits, demo]);

  const scene = ann?.scene ?? NEUTRAL_SCENE;
  const picks = demo
    ? ["translation", "background", "old_words"].map(byId).filter((d): d is FeatureDef => !!d).map((def) => ({ def, why: def.blurb }))
    : registry.deskPicks(traits, genre, fits);

  // the pages either side are in memory before they're asked for
  useEffect(() => {
    if (page && book && page.book_id === id) warmPages(id, book, page.chapter, page.page);
  }, [id, page, book]);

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
      track(id, "wisp_open", position, { kind: w.kind });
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
  // SC1: the composed score for this page (sarvam-105b writes it; the browser performs it)
  const [composed, setComposed] = useState<Score | null>(null);
  useEffect(() => {
    if (!page) return;
    let off = false;
    fetchScore(id, page.chapter, page.page, position).then((s) => !off && setComposed(s));
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page]);
  const atmosphere = useAtmosphere(ann ? scene : null, speaking, composed);
  // the score follows the reader: intensity by passage, silence on the tense line, a swell at the stop,
  // and a character's motif when they step in or start to speak
  useEffect(() => {
    if (speaking && speaker && speaker !== "narrator") score.motif(speaker);
  }, [speaker, speaking]);

  // ---------- friends and readers (PRD 7.14) ----------
  const pageSocial = usePageSocial(id, page?.chapter, page?.page);
  const [sending, setSending] = useState<LineToSend | null>(null);
  const [paraAt, setParaAt] = useState<number | null>(null);
  const linesAt = useMemo(() => {
    const out: Record<number, typeof pageSocial.lines> = {};
    for (const l of pageSocial.lines) {
      const p = [...(page?.passages ?? [])].reverse().find((x) => x.start <= l.position) ?? page?.passages[0];
      if (p) (out[p.start] ??= []).push(l);
    }
    return out;
  }, [pageSocial.lines, page]);
  const chapterAt = (pos: number) => book?.toc.filter((t) => t.start <= pos).pop()?.index ?? page?.chapter ?? 0;

  // ---------- turning pages ----------
  const turn = useCallback(
    (d: 1 | -1) => {
      if (!page || !book) return;
      setDir(d);
      clearPick();
      setAt((cur) => {
        if (!cur) return cur;
        const count = cur.chapter === page.chapter ? page.pages_in_chapter : book.toc[cur.chapter].pages;
        const next = cur.page + d;
        if (next >= 0 && next < count) return { chapter: cur.chapter, page: next };
        if (d > 0 && cur.chapter + 1 < book.toc.length) return { chapter: cur.chapter + 1, page: 0 };
        if (d < 0 && cur.chapter > 0) return { chapter: cur.chapter - 1, page: Math.max(book.toc[cur.chapter - 1].pages - 1, 0) };
        return cur;
      });
    },
    [page, book, clearPick],
  );
  const jumpTo = useCallback(
    (pos: number) => {
      if (!book) return;
      setDir(pos >= position ? 1 : -1);
      target.current = pos;
      const next = locate(book, pos);
      if (page && next.chapter !== page.chapter) setBack(position);
      setAt(next);
      setAskOpen(false);
    },
    [book, position, page],
  );
  useEffect(() => {
    jumpRef.current = jumpTo;
  }, [jumpTo]);

  const at_ = params.get("at");
  useEffect(() => {
    if (at_) jumpRef.current(Number(at_));
  }, [at_]);

  // ---------- listening ----------
  async function listen() {
    if (!page || !book) return;
    // A4: L / Listen pauses and resumes in place, it doesn't restart the page
    const pageKey = `${id}:${page.chapter}:${page.page}`;
    if (speaking) return voice.pause();
    if (voice.paused && player.state.meta.pageKey === pageKey) return voice.resume();
    const meta = { bookId: id, title: book.title, language, sourceLanguage: book.language, pageKey };
    following.current = true;
    player.preparing(true);
    try {
      try {
        // A1: the first clip plays as soon as it's made; the rest queue up behind it
        streamAbort.current?.abort();
        const ctrl = new AbortController();
        streamAbort.current = ctrl;
        let started = false;
        const n = await streamCast(id, page.chapter, page.page, language, (c) => {
          if (ctrl.signal.aborted) return;
          if (!started) {
            started = true;
            player.begin(meta);
          }
          player.add(c);
        }, ctrl.signal);
        if (started) {
          voice.close();
          return;
        }
        if (n === 0 && ctrl.signal.aborted) return;
      } catch (e) {
        voice.stop();
        // A6: say so, instead of quietly switching to one voice
        moments.push({ id: `cast-fail:${page.chapter}:${page.page}`, kicker: "FULL CAST UNAVAILABLE", line: "Reading this page in one voice.", why: errorText(e, "The cast couldn't be made just now."), ms: 6000 });
      }
      const text = page.passages.map((p) => p.sentences.join(" ")).join("\n\n");
      const r = await api.readAloud(text, language, book.language, 1);
      player.playClips(r.audios.map((audio) => ({ audio, speaker: "narrator", text: r.text })), meta);
    } catch (e) {
      moments.push({ id: `err:${Date.now()}`, kicker: "VOICE · UNAVAILABLE", line: errorText(e, "Couldn't read this page aloud.") });
    } finally {
      player.preparing(false);
    }
  }

  // ---------- pins, seals, ponder ----------
  async function addPin(question: string, pos: number) {
    if (demo) return lock(LOCKS.pin);
    const tmp = `tmp-${Date.now()}`;
    const at = pos || position;
    setPins((l) => [...l, { id: tmp, question, answered: false, position: at }]);
    setFreshPin(tmp);
    playMoment("discover");
    try {
      const p = await companionApi.pin(id, question, at);
      setFreshPin(p.id);
      setPins((l) => [...l.filter((x) => x.id !== tmp && x.id !== p.id), p]);
      if (!local.get<boolean>("taught:pin", false)) {
        local.set("taught:pin", true);
        moments.push({ id: "taught-pin", kicker: "PINNED · IN THE MARGIN", line: pick(question, [`“${question.slice(0, 60)}${question.length > 60 ? "…" : ""}” is pinned beside the line.`, "Your question is pinned beside the line.", "Pinned. The book will know when it answers you."]), why: "Keep reading. When the book answers it, the pin turns and calls you back." });
      }
    } catch (e) {
      setPins((l) => l.filter((x) => x.id !== tmp));
      moments.push({ id: `err:${Date.now()}`, kicker: "PIN · FAILED", line: errorText(e, "Couldn't pin that.") });
    }
  }
  async function seal(question: string, guess: string, confidence: number) {
    const tmp = `tmp-${Date.now()}`;
    setEnvelopes((l) => [{ id: tmp, question, guess, status: "sealed" } as Envelope, ...l]);
    setSealSeed(undefined);
    void companionApi
      .seal(id, question, guess, confidence / 100, position)
      .then((env) => setEnvelopes((l) => [env, ...l.filter((x) => x.id !== tmp && x.id !== env.id)]))
      .catch((e) => {
        setEnvelopes((l) => l.filter((x) => x.id !== tmp));
        setSealSeed(question);
        moments.push({ id: `seal-err:${tmp}`, kicker: "PREDICTION · FAILED", line: errorText(e, "Couldn't save that prediction."), why: `Your guess: “${guess}”`, ms: 12000, action: { label: "try again", run: () => setSealOpen(true) } });
      });
  }

  // ---------- hold a line ----------
  const failed = (what: string) => (e: unknown) => moments.push({ id: `err:${Date.now()}`, kicker: `${what} · FAILED`, line: errorText(e, "Couldn't do that. Try again in a moment.") });
  const askAbout = (q: string) => {
    setAskSeed({ q, n: Date.now() });
    setAskOpen(true);
  };
  const openTool = (toolId: string, selection?: { text: string; position: number }) => {
    const def = byId(toolId);
    if (!def) return false;
    if (def.surface === "settings") setSettingsOpen(true);
    else setTool({ def, selection });
    return true;
  };
  const hear = (text: string, to?: string) => {
    following.current = false; // one line, not the page: no turning after it
    void player
      .playText(text, { bookId: id, title: book?.title, language: to ?? book?.language ?? language, sourceLanguage: book?.language ?? language })
      .catch(failed("VOICE"));
  };
  const lineActions = {
    keep: (p: Picked) => {
      // Keep only ever adds: toggling would drop a line that is already kept
      if (favourites.items?.some((f) => f.kind === "line" && f.ref === `${id}:${p.position}`))
        return void moments.push({ id: `kept:${p.position}`, kicker: "KEPT", line: "Already in your favourites.", ms: 2500 });
      moments.push({ id: `kept:${p.position}`, kicker: "KEPT", line: "This line is in your favourites.", ms: 2500 });
      // the same tap puts it in the list Morning line draws from (deduped there by the line itself)
      const at = Math.min(p.position, position);
      studyApi.saveLine(id, at, position, undefined, p.text).catch(() => studyApi.saveLine(id, at, position).catch(failed("KEEP")));
      // toggleFavourite shows the heart at once and rolls back by itself
      toggleFavourite({ kind: "line", ref: `${id}:${p.position}`, book_id: id, work_id: book ? workIdFor(book) : undefined, chapter: chapterAt(p.position), text: p.text.split(/\s+/).slice(0, 25).join(" "), title: book?.title }).catch(failed("KEEP"));
    },
    keepWord: (p: Picked) => {
      const word = p.text.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, "");
      moments.push({ id: `word:${word}`, kicker: "WORD BANK", line: `Keeping “${word}”…`, ms: 2500 });
      // the word bank stores a meaning with each word, so look it up in this sentence first
      fictionApi
        .word(id, word, p.position, language)
        .then((d) => fictionApi.addWord(id, word, d.meaning, d.sentence, p.position))
        .then(() => moments.push({ id: `word-ok:${word}`, kicker: "WORD BANK", line: `“${word}” is in your word bank.`, ms: 2500 }))
        .catch(failed("KEEP WORD"));
    },
    voiceNote: (p: Picked) => void openTool("voice_notes", p),
    comment: (p: Picked) => setParaAt(p.position),
    ask: (p: Picked) => askAbout(`About “${p.text.slice(0, 120)}”: `),
    lost: (p: Picked) => markConfused(p.position),
    goingOn: (p: Picked) => askAbout(`What's going on here: “${p.text.slice(0, 160)}”?`),
    hear: (p: Picked) => hear(p.text),
    hearHindi: (p: Picked) => hear(p.text, "hi-IN"),
    seal: (p: Picked) => {
      setSealSeed(`What happens after “${p.text.slice(0, 60)}”?`);
      setSealOpen(true);
    },
    pin: (q: string, at: number) => void addPin(q, at),
    send: (p: Picked) => setSending({ text: p.text, position: p.position, chapter: chapterAt(p.position) }),
    ...(demo && {
      keep: () => lock(LOCKS.keep),
      keepWord: () => lock(LOCKS.keep),
      voiceNote: () => lock(LOCKS.note),
      comment: () => lock(LOCKS.comment),
      lost: () => lock(LOCKS.lost),
      seal: () => lock(LOCKS.predict),
      pin: () => lock(LOCKS.pin),
      send: () => lock(LOCKS.send),
    }),
  };

  // ---------- window events: other parts of the app drive the reader ----------
  const commandRef = useRef<(cmd: string) => void>(() => {});
  commandRef.current = (cmd) => {
    if (cmd === "next") turn(1);
    else if (cmd === "back") turn(-1);
    else if (cmd === "who") askAbout("Who is here on this page?");
    else if (cmd === "slower") player.setSpeed(player.state.speed - 0.15);
    else if (cmd === "faster") player.setSpeed(player.state.speed + 0.15);
    else if (cmd === "pause") voice.pause();
    else if (cmd === "play") {
      if (!speaking) void listen();
    }
  };
  const openToolRef = useRef(openTool);
  openToolRef.current = openTool;
  useEffect(() => {
    const command = (e: Event) => commandRef.current((e as CustomEvent<{ cmd: string }>).detail.cmd);
    const open = (e: Event) => void openToolRef.current((e as CustomEvent<{ id: string }>).detail.id);
    addEventListener("bb:reader-command", command);
    addEventListener("bb:open-tool", open);
    return () => {
      removeEventListener("bb:reader-command", command);
      removeEventListener("bb:open-tool", open);
    };
  }, []);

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

  // ---------- discovery nudges ----------
  const t = useT();
  const [touring, setTouring] = useState(false);
  const hard = useMemo(() => (page && (book?.language ?? "en").startsWith("en") ? hardWords(page.passages.map((p) => p.sentences.join(" ")).join(" ")) : undefined), [page, book]);
  // using a feature any way at all is knowing it
  useEffect(() => {
    const used: [unknown, string][] = [[askOpen, "ask"], [talk || calling, "talk"], [sealOpen, "guess"], [paraAt != null, "comment"], [sending, "send"], [toolsOpen, "tools"], [aaOpen, "aa"], [guideOpen, "guide"], [speaking, "listen"], [picked, "hold"], [openEnt, "names"]];
    for (const [on, fid] of used) if (on) settle(fid);
    if (openEnt || speaking || askOpen) settle("first_help");
  }, [askOpen, talk, calling, sealOpen, paraAt, sending, toolsOpen, aaOpen, guideOpen, speaking, picked, openEnt]);
  const toolNudges = useMemo<Nudge[]>(
    () =>
      registry.FEATURES.filter((d) => ["desk", "line", "command"].includes(d.surface) && d.genres.some((g) => g === "any" || genres.includes(g)) && fits(d) && (!demo || DEMO_TOOLS.has(d.id)) && !["voice_notes", "keep_word"].includes(d.id)).map((d) => ({
        id: d.id,
        on: "reader",
        from: traits?.active?.some((a) => a.feature === d.id) ? 2 : 4,
        title: d.title,
        text: d.blurb,
        cta: "Open",
        tags: ASKS_INPUT.has(d.id) ? ["Your turn", "What do you think?"] : undefined,
      })),
    [genres, fits, demo, traits],
  );
  const onPage = [...new Set((ann?.entities ?? []).filter((e) => e.kind !== "place" && e.spans.some((s) => page?.passages.some((p) => p.start === s.passage_start))).map((e) => e.name))];
  const actNudge = (n: Nudge) => {
    const first = textRef.current && [...textRef.current.querySelectorAll<HTMLElement>("p[data-start]")].find((p) => p.getBoundingClientRect().bottom > 80);
    // selecting a line brings up "This line"
    const select = () => first && getSelection()?.selectAllChildren(first);
    if (n.id === "ask") setAskOpen(true);
    else if (n.id === "comment") first && setParaAt(Number(first.dataset.start));
    else if (n.id === "listen") void listen();
    else if (n.id === "hold" || n.id === "send") select();
    else if (n.id === "guess") setSealOpen(true);
    else if (n.id === "relationship") {
      const [a, b] = onPage;
      if (demo || !openTool("forecasts")) askAbout(`How do ${a} and ${b} stand with each other so far?`);
    } else if (n.id === "tools") setToolsOpen(true);
    else if (n.id === "talk") setTalk({ who: null });
    else if (n.id === "voice_notes") select();
    else if (n.id === "guide") setGuideOpen(true);
    else if (n.id === "story_map") nav(`/read/${id}/brain`);
    else if (n.id === "aa") setAaOpen(true);
    else if (n.id === "names" || n.id === "first_help") first?.parentElement?.querySelector<HTMLElement>("button[data-name], button[data-word]")?.click();
    else openTool(n.id);
  };

  // keys
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as Element)?.closest?.("input,textarea") || e.metaKey || e.ctrlKey || askOpen || talk || sealOpen || reveal || cmdOpen || sending || paraAt != null || toolsOpen || aaOpen) return;
      if (brainReveal || document.querySelector('[aria-modal="true"]')) return; // nothing turns behind a popup
      const key = e.key.toLowerCase();
      if (key === "arrowright" || key === "pagedown") turn(1);
      else if (key === "arrowleft" || key === "pageup") turn(-1);
      else if (key === "a") setAskOpen(true);
      else if (key === "t") setTalk({ who: null });
      else if (key === "e") setSealOpen(true);
      else if (key === "b" && !demo) nav(`/read/${id}/brain`);
      else if (key === "m") atmosphere.toggle();
      else if (key === "l") void listen();
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  });

  // MomentsLayer (below) owns new people, new tools, scene changes, guesses and chapter news

  const commands: Command[] = [
    { id: "guide", label: "What to read", also: "contents chapters guide path skim", hint: "chapters and why", icon: <ListOrdered size={16} />, run: () => setGuideOpen(true) },
    { id: "listen", label: speaking ? "Stop listening" : "Listen to this page", hint: "voices of the cast", icon: <Headphones size={16} />, keys: "L", run: () => void listen() },
    { id: "talk", label: "Talk to someone you've met", hint: `${people.length} ${people.length === 1 ? "person" : "people"}`, icon: <MessagesSquare size={16} />, keys: "T", run: () => setTalk({ who: null }) },
    { id: "seal", label: "Make a prediction", also: "seal a guess", hint: "opens when the story gets there", icon: <Mail size={16} />, keys: "E", run: () => setSealOpen(true) },
    ...(demo ? [] : [{ id: "brain", label: "Open the Story map", also: "brain book brain", hint: "people · places · threads", icon: <Brain size={16} />, keys: "B", run: () => nav(`/read/${id}/brain`) }]),
    { id: "settings", label: "Settings", hint: "language · voices · help · sound", icon: <Settings2 size={16} />, run: () => setSettingsOpen(true) },
    { id: "sound", label: atmosphere.on ? "Quiet the room" : "Bring back the room's sound", hint: scene.sound?.music?.mood ?? "", icon: <Music2 size={16} />, keys: "M", run: atmosphere.toggle },
  ];
  // ---------- LC1: leave the cover a picture of where the story is ----------
  useEffect(() => {
    if (!page || !book) return;
    saveCoverState(id, {
      mood: ann?.scene.mood,
      place: ann?.scene.place ?? null,
      time: ann?.scene.time ?? null,
      chapter: page.chapter,
      chapters: book.toc.length,
      people: (brain?.people ?? []).map((p) => p.name),
      fav: profile?.favourite_people?.[0] ?? null,
      progress: Math.min(1, position / Math.max(1, book.toc[book.toc.length - 1]?.end ?? 1)),
    });
  }, [id, page, book, ann, brain, profile, position]);

  // ---------- IM3: listening follows the book ----------
  const listenNext = useRef(false);
  autoTurn.current = () => {
    if (!page || !book || brainReveal) return; // the reveal turns the page when it closes
    const lastOfBook = page.page + 1 >= page.pages_in_chapter && page.chapter + 1 >= book.toc.length;
    if (lastOfBook) {
      following.current = false;
      return;
    }
    listenNext.current = true;
    turn(1);
  };
  useEffect(() => {
    if (!page || !listenNext.current) return;
    listenNext.current = false;
    const t = setTimeout(() => following.current && !player.slept && void listen(), 700); // a breath between pages
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);
  // the passage being read right now glows, and the page keeps it in view
  const reading = useMemo(() => {
    if (!speaking || !page) return null;
    const c = player.clips[clipIdx];
    if (!c?.audio) return null;
    if (c.passage_start != null) return c.passage_start;
    const norm = (t: string) => t.replace(/[_“”"'‘’]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
    if (!c.text) return null;
    const head = norm(c.text).slice(0, 28);
    const hit = page.passages.find((p) => norm(p.sentences.join(" ")).includes(head));
    return hit?.start ?? null;
  }, [speaking, clipIdx, page]);
  useEffect(() => {
    if (reading == null) return;
    const el = textRef.current?.querySelector(`[data-start="${reading}"]`);
    const r = el?.getBoundingClientRect();
    if (el && r && (r.top < 80 || r.bottom > innerHeight - 120)) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [reading]);

  useEffect(() => {
    player.at(reading ?? page?.passages[0]?.start ?? 0);
  }, [reading, page]);

  // PE7 listen first: open the book and it starts reading to you (once per visit; page turns follow)
  const autoListened = useRef(false);
  useEffect(() => {
    if (!page || !book || autoListened.current || speaking || !(a11y().audio_first || (kids && local.get("kids-read-along", true)))) return;
    // marked only once it fires, so a late re-render can't cancel it for good
    const t = setTimeout(() => {
      autoListened.current = true;
      void listen();
    }, 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, book, kids]);

  // SC1 cue: the score follows the passage being read
  useEffect(() => {
    if (!composed || !page) return;
    score.at(reading ?? page.passages[0]?.start ?? 0);
  }, [composed, reading, page]);

  // ---------- V1: the voice agent's steps, carried out on this page ----------
  useEffect(() => {
    setAgentContext({ book_id: id, position, chapter: page?.chapter ?? null, page: page?.page ?? null, screen: "reader", language });
  }, [id, position, page, language]);
  const agentRef = useRef<(s: AgentStep) => boolean>(() => false);
  agentRef.current = (s: AgentStep) => {
    const a = s.args ?? {};
    switch (s.tool) {
      case "next_page": turn(1); return true;
      case "prev_page": turn(-1); return true;
      case "jump_to": jumpTo(Number(a.position)); return true;
      case "go_chapter": {
        const c = book?.toc.find((t) => t.index === Number(a.chapter));
        if (c) jumpTo(c.start);
        return true;
      }
      case "open_feature": {
        const def = byId(String(a.id));
        if (!def) return false;
        if (def.surface === "settings") setSettingsOpen(true);
        else setTool({ def });
        return true;
      }
      case "translate": {
        const def = byId("translation");
        if (def) setTool({ def });
        return true;
      }
      case "open_screen":
        if (a.screen === "brain") { nav(`/read/${id}/brain`); return true; }
        return a.screen === "reader";
      case "brain_act": nav(`/read/${id}/brain#${a.act}`); return true;
      case "read_aloud": {
        const lang = a.language ? String(a.language) : null;
        const pace = a.pace ? Number(a.pace) : 1;
        if (lang && book && page && lang !== book.language) {
          const text = page.passages.map((p) => p.sentences.join(" ")).join("\n\n");
          hear(text, lang);
        } else {
          voice.rate = pace;
          if (!speaking) void listen();
        }
        return true;
      }
      case "pause": voice.pause(); return true;
      case "faster": player.setSpeed(player.state.speed + 0.15); return true;
      case "slower": player.setSpeed(player.state.speed - 0.15); return true;
      case "open_talk": setTalk({ who: a.character ? String(a.character) : null }); return true;
      case "open_settings": setSettingsOpen(true); return true;
      case "pin": if (a.question) void addPin(String(a.question), position); return true;
      case "seal_guess": setSealOpen(true); return true;
      default: return false;
    }
  };
  useEffect(() => {
    const on = (e: Event) => {
      if (agentRef.current((e as CustomEvent<AgentStep>).detail)) e.preventDefault();
    };
    addEventListener("bb:agent-step", on);
    return () => removeEventListener("bb:agent-step", on);
  }, []);
  useEffect(() => {
    if (!page) return;
    const s = takePendingStep();
    if (!s) return;
    const t = setTimeout(() => agentRef.current(s), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!page]);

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

  const momentProps: MP = { bookId: id, book, position, chapter: page?.chapter ?? 0, page: page?.page ?? 0, language, onJump: jumpTo, onClose: () => {} };
  const chapterProgress = page ? (page.page + 1) / Math.max(page.pages_in_chapter, 1) : 0;
  const lastPage = page && page.page + 1 === page.pages_in_chapter;
  const bookEnd = !!lastPage && !!book && page.chapter + 1 >= book.toc.length;
  // after the first story chapter the Brain shows what it gathered, once per book
  const chapterNext = () => {
    if (!demo && page && page.chapter >= 1 && !local.get(`brain-revealed:${id}`, false)) {
      local.set(`brain-revealed:${id}`, true);
      setBrainReveal(true);
    } else turn(1);
  };
  const canBack = !!page && (page.page > 0 || page.chapter > 0);
  const canNext = !!page && !!book && (!lastPage || page.chapter + 1 < book.toc.length);
  const quick = [
    { label: "Contents and what to read", run: () => setGuideOpen(true) },
    { label: "Talk to someone", run: () => setTalk({ who: null }) },
    { label: "Make a prediction", run: () => setSealOpen(true) },
    ...(demo
      ? [{ label: "Read in my language", run: () => void openTool("translation") }]
      : [{ label: "Story map", run: () => nav(`/read/${id}/brain`) }]),
    { label: atmosphere.on ? "Room sound off" : "Room sound on", run: atmosphere.toggle },
    { label: "Settings", run: () => setSettingsOpen(true) },
    // phones keep the page clear: hands-free mode starts from here (its button shows while it is on)
    ...(innerWidth < 640 ? [{ label: "Hands-free", run: () => void setTimeout(() => document.querySelector<HTMLButtonElement>('button[title^="Say: next"]')?.click(), 100) }] : []),
  ];

  return (
    <div className="relative min-h-dvh">
      <Room focus pulse={moments.pulse} light={ann ? { intensity: scene.light?.intensity, label: `${scene.light?.label ?? ""} ${scene.mood ?? ""}`, time: scene.time, weather: scene.weather } : undefined} />

      {/* top line */}
      <header className="fixed inset-x-0 top-0 z-30 bg-gradient-to-b from-room from-80% to-transparent px-5 pt-3 pb-4 sm:px-8">
        <motion.div animate={{ opacity: awake ? 1 : 0.75 }} transition={softSpring} className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link to="/library" className="rounded-full p-1.5 text-ivory-3 transition hover:bg-white/5 hover:text-ivory max-sm:-ml-2.5 max-sm:p-3" aria-label="Back to the library">
            <ArrowLeft size={17} />
          </Link>
          <span className="truncate font-serif text-[17px] text-ivory-2 italic">{book?.title}</span>
          {page && <span className="hidden truncate text-xs text-ivory-3 sm:inline">· {cleanTitle(page.chapter_title)}</span>}
          <CategoryChip genre={traits?.genre} className="shrink-0 max-lg:hidden!" />
        </div>
        <div className="flex items-center gap-4">
          <ReadingNow bookId={id} />
          {ann && scene.place && <span className="hidden text-xs text-ivory-3 md:inline">{scene.place}</span>}
        </div>
        </motion.div>
      </header>
      {/* the silk ribbon: progress to the chapter's end */}
      <div className="fixed top-0 left-1/2 z-30 h-[3px] w-[min(41rem,calc(100vw-1.5rem))] -translate-x-1/2 overflow-hidden rounded-b-full bg-white/[0.05]">
        <motion.div className="h-full bg-gradient-to-r from-maroon to-maroon-3" animate={{ width: `${chapterProgress * 100}%` }} transition={softSpring} />
      </div>

      {hasPeople && <Dossiers present={(ann?.present ?? []).map((p) => p.name)} people={brain?.people ?? []} speaking={speaking ? speaker : null} fresh={null} favourites={profile?.favourite_people ?? []} onTalk={(n) => setTalk({ who: n })} />}
      <Desk
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        picks={picks}
        quick={quick}
        simple={kids}
        pins={pins}
        envelopes={envelopes}
        threads={threads}
        onJump={jumpTo}
        onOpenEnvelope={setReveal}
        tools={deskTools}
        locked={demo ? (d) => !DEMO_TOOLS.has(d.id) : undefined}
        lockedQuick={demo ? ["Talk to someone", "Make a prediction", "Settings"] : undefined}
        onTool={(def) => openTool(def.id)}
      />

      <div className="mx-auto w-full max-w-[44rem] px-3 pt-20 pb-44 sm:px-6">
        {book && page && book.toc.length > 1 && (
          <nav aria-label="Chapters" className="mb-3 flex items-center justify-center gap-2 text-sm text-ivory-3">
            <button type="button" aria-label="Previous chapter" disabled={page.chapter <= 0} onClick={() => jumpTo(book.toc[page.chapter - 1].start)} className="rounded-full px-3 py-2 hover:text-ivory disabled:opacity-30">
              ‹
            </button>
            <select aria-label="Go to chapter" value={page.chapter} onChange={(e) => jumpTo(book.toc[Number(e.target.value)].start)} className="min-w-0 max-w-[16rem] truncate rounded-full border border-line-2 bg-room-2 px-3 py-1.5 text-ivory-2">
              {book.toc.map((c, i) => (
                <option key={c.index} value={i}>
                  {c.title}
                </option>
              ))}
            </select>
            <button type="button" aria-label="Next chapter" disabled={page.chapter >= book.toc.length - 1} onClick={() => jumpTo(book.toc[page.chapter + 1].start)} className="rounded-full px-3 py-2 hover:text-ivory disabled:opacity-30">
              ›
            </button>
          </nav>
        )}
        {page && (
          <div className="mb-2 flex flex-wrap items-center justify-center gap-3 text-xs text-ivory-3">
            <span>About {Math.max(1, Math.round((page.passages.reduce((n, p) => n + p.sentences.join(" ").split(/\s+/).length, 0) * (page.pages_in_chapter - page.page)) / 220))} min left in this chapter</span>
            {back != null && (
              <button type="button" onClick={() => (jumpTo(back), setBack(null))} className="rounded-full border border-line-2 px-3 py-1 text-ivory-2 hover:text-ivory">
                Back to where I was
              </button>
            )}
          </div>
        )}
        {pageErr ? (
          <ErrorLine onRetry={() => at && setAt({ ...at })}>{pageErr}</ErrorLine>
        ) : !page ? (
          <div role="status" aria-label="Opening the book" className="space-y-4 rounded-[22px] bg-leaf px-7 py-16 sm:px-14">
            <LoadingTip className="pb-6" />
            {[92, 100, 96, 88, 100, 94, 60].map((w, i) => (
              <div key={i} className="h-4 rounded bg-ivory-3/20" style={{ width: `${w}%` }} />
            ))}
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
            {drifted && (
              <InPage onClose={() => (local.set("drifted", null), setDrifted(null))}>
                <p className="font-serif text-ivory">
                  You drifted off at {book?.toc[chapterAt(drifted.position)]?.title ?? "an earlier line"}. Start from there?
                </p>
                <button
                  onClick={() => {
                    jumpTo(drifted.position);
                    local.set("drifted", null);
                    setDrifted(null);
                  }}
                  className="mt-3 rounded-full bg-maroon px-4 py-2 text-sm text-ivory"
                >
                  Start from there
                </button>
              </InPage>
            )}
            {arrivalShown && !arrival.first && arrival.awayMs > 6 * 3600e3 && Moments.previously && (
              <InPage onClose={() => setArrivalShown(false)}>
                <Adapted
                  book={id}
                  what={arrival.awayMs < 864e5 ? "just your last line" : arrival.awayMs < 3 * 864e5 ? "a short recap" : "the full recap"}
                  why={arrival.awayMs < 864e5 ? "You were here earlier today." : `You've been away ${Math.round(arrival.awayMs / 864e5)} days.`}
                  className="mb-3"
                />
                <Moments.previously {...momentProps} awayMs={arrival.awayMs} onClose={() => setArrivalShown(false)} />
              </InPage>
            )}
            <div className="mb-3 flex flex-wrap items-center gap-x-5 font-sans text-[13px] not-italic">
              <button type="button" data-listen-here onClick={() => void listen()} className="flex min-h-9 items-center gap-1.5 text-maroon-3 hover:text-ivory">
                <Headphones size={14} /> {speaking ? t("help.pause", "Pause") : t("help.listen", "Listen from here")}
              </button>
              {!turned && !tourDone("helpers") && (
                <button type="button" onClick={() => setTouring(true)} className="min-h-9 text-ivory-3 underline underline-offset-4 hover:text-ivory">
                  {t("help.tour", "Show me in 30 seconds")}
                </button>
              )}
            </div>
            {/* phones have no margin: who is in the room, and this page's pins, sit above the words */}
            {hasPeople && !!ann?.present?.length && (
              <div aria-label="In this scene" className="mb-3 flex w-0 min-w-full items-center gap-1 overflow-x-auto font-sans not-italic lg:hidden">
                <span className="shrink-0 pr-1 text-[11px] text-ivory-3">In the room</span>
                {ann.present.slice(0, 5).map((p) => (
                  <button key={p.id} type="button" onClick={() => setTalk({ who: p.name })} aria-label={`Talk to ${p.name}`} className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-line-2 py-1 pr-3 pl-1 text-xs text-ivory-2">
                    <Cameo name={p.name} size={28} live={!!speaking && speaker === p.name} />
                    {p.name}
                  </button>
                ))}
              </div>
            )}
            {pagePins.length > 0 && (
              <div className="mb-3 flex w-0 min-w-full flex-col gap-1 font-sans not-italic lg:hidden">
                {pagePins.map((p) => (
                  <button key={p.id} type="button" onClick={() => (p.answered && p.answer_position != null ? jumpTo(p.answer_position) : setToolsOpen(true))} className="flex min-h-10 items-center gap-2 text-left text-xs text-ivory-3">
                    <span className="shrink-0 text-maroon-3">{p.answered ? "Answered" : "Pinned"}</span>
                    <span className="min-w-0 truncate">{p.question}</span>
                  </button>
                ))}
              </div>
            )}
            <LivingText
              ref={textRef}
              page={page}
              entities={hasPeople ? (ann?.entities ?? []) : []}
              ponder={null}
              dimAfter={false}
              verse={genre === "poetry_plays"}
              hard={hard}
              onWord={(word, at) => {
                settle("hard_word");
                settle("first_help");
                openTool("old_words", { text: word, position: Math.min(at, position) });
              }}
              style={bookStyle(readingPrefs, kids)}
              speaking={speaking ? speaker : null}
              voicing={speaking && reading != null ? { starts: [reading], who: speaker } : null}
              calling={impressions.filter((m) => m.revisit && !m.revisited).map((m) => m.character)}
              onName={(entity, el) => setOpenEnt((c) => (c?.entity.id === entity.id ? null : { entity, el }))}
              side={sideVoices}
              reading={reading}
              readingSentences={speaking ? (player.clips[clipIdx]?.sentences ?? null) : null}
              wrap={fold.data?.enabled ? (start, node) => <FoldablePassage fold={fold.get(start)}>{node}</FoldablePassage> : undefined}
              margin={(start) => (
                <>
                  {turned && wisp && wisp.anchor_passage === start && <WispEmber key={`${page.chapter}:${page.page}`} wisp={wisp} note={sparse ? (profile?.pace === "fast" ? "ONE EMBER A CHAPTER · YOU READ FAST" : "ONE EMBER A CHAPTER · YOU LET THEM PASS") : undefined} onOpen={openWisp} onIgnore={() => track(id, "wisp_ignore", position, { kind: wisp.kind })} />}
                  {studyBook && <QueryMark onMark={() => markConfused(start)} />}
                  {linesAt[start] && <FriendEmbers key={`${page.chapter}:${page.page}:f`} lines={linesAt[start]} />}
                  <ParagraphBubble count={pageSocial.counts[String(start)] ?? 0} onOpen={() => (demo ? lock(LOCKS.comment) : setParaAt(start))} />
                </>
              )}
              lang={language}
            />
            {lastPage && !bookEnd && (
              <ChapterEndFlow
                key={`end:${page.chapter}`}
                bookId={id}
                chapter={page.chapter}
                position={position}
                genre={genre}
                subgenre={traits?.genre?.subgenre ?? null}
                onNext={chapterNext}
                onStop={() => nav("/library")}
              />
            )}
            {!demo && bookEnd && !bookEndDone && <BookEndRitual bookId={id} onClose={() => setBookEndDone(true)} />}
            {lastPage && <NextOnPath key={`path:${page.chapter}`} bookId={id} chapter={page.chapter} onJump={jumpTo} />}
            <StillThinking pending={preparing} />
            {!demo && OfflineTonightChip && lastPage && <OfflineTonightChip {...momentProps} />}
            {canNext && !(lastPage && !bookEnd) && (
              <button type="button" onClick={() => turn(1)} className="mx-auto mt-12 flex min-h-11 items-center gap-2 rounded-full border border-line-2 px-6 text-ivory-2 hover:text-ivory">
                <span className="font-serif italic">{lastPage ? "Next chapter" : "Next page"}</span>
                <ChevronRight size={15} />
              </button>
            )}
            <MarginPins pins={pagePins} tops={pinTops} fresh={freshPin} onJump={jumpTo} />
          </Leaf>
        )}
      </div>

      <BottomBar
        onBack={() => turn(-1)}
        onNext={() => turn(1)}
        canBack={canBack}
        canNext={canNext}
        listening={speaking}
        preparing={preparing}
        onListen={() => void listen()}
        onAsk={() => setCmdOpen(true)}
        onTools={() => (setAaOpen(false), setToolsOpen((o) => !o))}
        onAa={() => (setToolsOpen(false), setAaOpen((o) => !o))}
        toolsOpen={toolsOpen}
        aaOpen={aaOpen}
        big={kids}
        voiceColor={whoColor(speaker)}
        page={page ? page.page + 1 : undefined}
        pages={page?.pages_in_chapter}
        brain={demo ? undefined : <BrainCounter bookId={id} position={position} chapter={page?.chapter ?? 0} />}
      />
      <AaMenu kids={kids} open={aaOpen} onClose={() => setAaOpen(false)} exam={ExamToggle && genre === "academic" && <ExamToggle {...momentProps} onClose={() => setAaOpen(false)} />} />
      <NowPlayingBar />
      <NotedChip />
      {!demo && page && turned && (
        <ErrorBoundary fallback={null}>
        <MomentsLayer
          bookId={id}
          chapter={page.chapter}
          page={page.page}
          position={position}
          genre={genre}
          subgenre={traits?.genre?.subgenre ?? null}
          pageIndex={pageIndex}
          rightPanelOpen={!!tool || askOpen || toolsOpen}
          onOpenTool={(tid, selection) => void openTool(tid, selection)}
          onJump={jumpTo}
        />
        </ErrorBoundary>
      )}
      {touring && <Spotlight id="helpers" steps={HELPER_TOUR} delay={0} onDone={() => (settle("first_help"), setTouring(false))} />}
      {page && (
        <ErrorBoundary fallback={null}>
          <Nudges where="reader" page={pageIndex - (arrival.first ? 0 : 1)} later={page.chapter > 0 || page.page + 1 === page.pages_in_chapter} extra={toolNudges} names={onPage.length > 1 && hasPeople ? [onPage[0], onPage[1]] : undefined} onAct={actNudge} />
        </ErrorBoundary>
      )}
      <ErrorBoundary fallback={null}>
        <BrainReveal bookId={id} position={position} open={brainReveal} onClose={() => (setBrainReveal(false), turn(1))} />
      </ErrorBoundary>

      {!demo && !askOpen && !cmdOpen && !talk && !calling && !sending && paraAt == null && <VoiceAgent className="bottom-24 right-6 max-sm:right-1! max-sm:bottom-2! max-sm:[&>button[aria-pressed=false]]:hidden" />}
      {/* PE7 screen readers hear where they are */}
      <div aria-live="polite" className="sr-only">
        {page && book ? `${book.title}, chapter ${page.chapter}, page ${page.page + 1} of ${page.pages_in_chapter}.${ann?.scene.place ? ` In ${ann.scene.place}.` : ""}` : ""}
      </div>
      <GuideSheet bookId={id} position={position} open={guideOpen} language={language} onClose={() => setGuideOpen(false)} onJump={jumpTo} />
      <CommandLine
        open={cmdOpen}
        setOpen={setCmdOpen}
        commands={commands}
        extra={(q) =>
          search(q, genres)
            .filter((d) => d.surface !== "moment" && ((d.id !== "thinkers_table" && d.id !== "library_links") || ownBooks >= 2))
            .map((d) => ({ id: `f:${d.id}`, label: d.title, hint: d.blurb, icon: <d.icon size={16} />, run: () => (d.surface === "settings" ? setSettingsOpen(true) : setTool({ def: d })) }))
        } language={language} onAsk={(q) => { setAskSeed({ q, n: Date.now() }); setAskOpen(true); }} />

      <MomentCaption moment={moments.current} onDismiss={moments.dismiss} />
      <SelectionBar locked={demo} picked={picked} onClose={clearPick} actions={lineActions} lineTools={lineTools} onLineTool={(def, pk) => setTool({ def, selection: { text: pk.text, position: pk.position } })} />
      <LinesAhead lines={pageSocial.ahead} />
      <SendLineSheet bookId={id} line={sending} onClose={() => setSending(null)} onSent={pageSocial.reload} />
      <ParagraphPanel bookId={id} start={paraAt} onClose={() => setParaAt(null)} onPosted={pageSocial.reload} />
      <FeatureSheet
        def={tool?.def ?? null}
        onClose={() => setTool(null)}
        props={{ bookId: id, book, position: tool?.def.id === "voice_notes" && tool.selection ? tool.selection.position : position, chapter: page?.chapter ?? 0, page: page?.page ?? 0, language, onJump: jumpTo, selection: tool?.selection }}
      />
      <Panel open={settingsOpen} onClose={() => setSettingsOpen(false)} kicker="settings · this book and you" title="Make it yours" width="min(480px, 100vw)">
        {SettingsSheet && (
          <SettingsSheet bookId={id} onClose={() => setSettingsOpen(false)}>
            {Narrator && <Narrator {...momentProps} onClose={() => setSettingsOpen(false)} />}
            <VoiceList bookId={id} language={language} position={position} />
            {book && (
              <div className="mt-5 border-t border-line pt-4">
                <div className="kicker mb-3">spoiler wall</div>
                <SpoilerSettings work={{ work_id: workIdFor(book), title: book.title }} />
              </div>
            )}
          </SettingsSheet>
        )}
      </Panel>

      {/* people card: stories and plays only */}
      <PresenceCard
        language={language}
        entity={hasPeople ? (openEnt?.entity ?? null) : null}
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

      <AskPanel open={askOpen} onClose={() => setAskOpen(false)} bookId={id} position={position} language={language} seed={askSeed} onGoTo={jumpTo} onPinned={() => void refreshPins(position, false)} />
      <CallScreen who={calling} bookId={id} position={position} language={language} voice={voice} speaking={speaking} onEnd={() => setCalling(null)} />
      <TalkStage
        onCall={(w) => {
          setTalk(null);
          voice.stop();
          setCalling(w);
        }}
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
      <SealComposer open={sealOpen} bookId={id} chapter={page?.chapter ?? 0} seed={sealSeed} onClose={() => setSealOpen(false)} onSeal={seal} />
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
    <motion.aside initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={softSpring} className="relative my-8 rounded-2xl border border-line-2 bg-white/[0.025] p-5 pt-9 font-sans sm:pt-5 [[data-mode=light]_&]:bg-black/[0.03]">
      {onClose && (
        // phones: a real tap target that sits above the card's content instead of under it
        <button onClick={onClose} className="absolute top-1 right-2 min-h-9 px-2 text-xs text-ivory-3 hover:text-ivory sm:top-3 sm:right-4 sm:min-h-0 sm:px-0">
          Later
        </button>
      )}
      {children}
    </motion.aside>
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
  // a chip only for a tool this reader can open
  const notes = active.filter((a, i, all) => a.why && (a.feature === "full_cast" || (!demoSession() && byId(a.feature))) && all.findIndex((b) => b.why === a.why) === i).slice(0, 3);
  const total = book?.toc.length ?? 0;
  return (
    <header className="mb-12 text-center">
      {total > 1 && chapter > 0 && <p className="mb-3 font-sans text-[13px] text-ivory-3 tabular-nums">Chapter {chapter} of {total - 1}</p>}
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
            <ul className="flex flex-col items-center gap-2 font-sans text-[13px] text-ivory-2">
              {notes.map((n) => (
                <li key={n.feature}>
                  <button onClick={() => onTool(n.feature)} className="inline-flex items-center gap-2 rounded-full border border-line-2 px-4 py-2 text-left transition hover:border-maroon-3 hover:text-ivory" title={n.label}>
                    <Sparkles size={13} aria-hidden className="shrink-0 text-maroon-3" />
                    {n.why}
                  </button>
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
