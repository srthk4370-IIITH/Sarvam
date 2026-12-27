"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowLeft,
  BookOpen,
  Brain,
  Camera,
  ChevronLeft,
  ChevronRight,
  Compass,
  Ellipsis,
  Headphones,
  History,
  Layers3,
  Mail,
  MessageCircleQuestion,
  MessagesSquare,
  Moon,
  Music2,
  Search,
  Sun,
  Square,
  Sparkle,
  Type,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  companionApi,
  errorText,
  isComingSoon,
  type BookContents,
  type CastClip,
  type Envelope,
  type Language,
  type Mood,
  type Page,
  type Pin,
} from "@/lib/api";
import { local } from "@/lib/local";
import { VoiceQueue, chime, crack } from "@/lib/sound";
import { BarButton, Dots, EmberDot, ErrorNote, Kbd, LAYER_COLOR, LAYER_LABEL, Toast, cx, ease, useToast, type Layer } from "@/components/ui";
import { CommandBar, useSlashKey, type Command } from "@/components/shell/CommandBar";
import { LensTray } from "@/components/BlockHost";
import { RewindBox, SyncedNarration, VoiceCommandButton } from "@/components/blocks/reading";
import { CliffResume, saveCliff } from "@/components/blocks/fiction";
import { fictionApi } from "@/lib/api-fiction";
import { useReadingTracker } from "@/components/blocks/you/hooks";
import { readingApi, type CommandResult } from "@/lib/api-reading";
import { Sheet } from "@/components/ui";
import { AskSheet } from "@/components/reader/AskSheet";
import { BookMenu } from "@/components/reader/BookMenu";
import { BrainPanels } from "@/components/reader/BrainPanels";
import { EnvelopeReveal, EnvelopeSheet } from "@/components/reader/Envelopes";
import { HmmSheet } from "@/components/reader/HmmSheet";
import { Interlude } from "@/components/reader/Interlude";
import { Previously } from "@/components/reader/Previously";
import { TalkSheet } from "@/components/reader/TalkSheet";
import { useBrain } from "@/components/reader/useBrain";
import { ForeEdge } from "@/components/reader/ForeEdge";
import { locate, threadsFrom, type LooseThread } from "@/lib/threads";
import { worldApi } from "@/lib/api-world";
import { livingApi, track, NEUTRAL_SCENE, type Annotations, type Entity, type Wisp } from "@/lib/api-living";
import { AmbientRoom, rimColour } from "@/components/living/AmbientRoom";
import { useAtmosphere } from "@/components/living/useAtmosphere";
import { LivingText } from "@/components/living/LivingText";
import { PresenceCard } from "@/components/living/PresenceCard";
import { getImpressions, type Impression } from "@/lib/api-genre";
import { PresenceRail, PonderCard, WispEmber } from "@/components/living/Margins";

type Panel = null | "brain" | "ask" | "talk" | "envelopes" | "hmm" | "menu" | "lens";
const AWAY_MS = 20 * 60 * 1000; // "Previously in…" after 20 minutes away

export function Reader() {
  const { id } = useParams<{ id: string }>();
  const reduce = useReducedMotion();
  const router = useRouter();

  const [book, setBook] = useState<BookContents | null>(null);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [chapter, setChapter] = useState(0);
  const [pageNo, setPageNo] = useState(0);
  const [page, setPage] = useState<Page | null>(null);
  const [pageError, setPageError] = useState("");
  const [fatal, setFatal] = useState("");
  const [interlude, setInterlude] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [previously, setPreviously] = useState(false);
  const { toast, show: showToast, clear: clearToast } = useToast();
  const [idle, setIdle] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [askSeed, setAskSeed] = useState<{ q: string; n: number } | null>(null);
  const [brainLayers, setBrainLayers] = useState<Record<Layer, boolean>>({
    people: true,
    places: false,
    threads: true,
    ideas: false,
  });

  // Listening
  const [listenLang, setListenLang] = useState("en-IN");
  const [pace, setPace] = useState(1);
  const [listenOpen, setListenOpen] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [translated, setTranslated] = useState("");
  const [speaker, setSpeaker] = useState<string | null>(null);
  const castClips = useRef<CastClip[] | null>(null);
  const castAvailable = useRef(true);
  const voice = useMemo(() => new VoiceQueue(), []);

  // The living page (PRD 6.4): scene, names, presence, wisp, pondering stop
  const [ann, setAnn] = useState<Annotations | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [openEnt, setOpenEnt] = useState<{ entity: Entity; el: HTMLElement } | null>(null);
  const [talkWho, setTalkWho] = useState<{ name: string; n: number } | null>(null);
  const [ponderOpen, setPonderOpen] = useState(false);
  const [talkedOnce, setTalkedOnce] = useState(true);
  const [impressions, setImpressions] = useState<Impression[]>([]);
  const loadImpressions = useCallback(
    (pos: number) => getImpressions(id, pos).then((r) => setImpressions(r.impressions)).catch(() => {}),
    [id],
  );
  const [cliffGone, setCliffGone] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setCliffGone(true), 12000);
    return () => clearTimeout(t);
  }, []);
  const [counts, setCounts] = useState<{ people: number; places: number; open: number } | null>(null);
  const [turnKey, setTurnKey] = useState(0);
  const passageEls = useRef(new Map<number, HTMLElement>());
  const leafRef = useRef<HTMLDivElement>(null);
  const [offsets, setOffsets] = useState<{ wisp: number | null; ponder: number | null }>({ wisp: null, ponder: null });

  // Moments
  const [pins, setPins] = useState<Pin[]>([]);
  const [pinsSoon, setPinsSoon] = useState(false);
  const [envelopes, setEnvelopes] = useState<Envelope[]>([]);
  const [envStatus, setEnvStatus] = useState<"idle" | "loading" | "soon" | "error">("idle");
  const [envError, setEnvError] = useState("");
  const [composing, setComposing] = useState(false);
  const [draftQuestion, setDraftQuestion] = useState("");
  const [reveal, setReveal] = useState<Envelope | null>(null);
  const [snapping, setSnapping] = useState(false);
  const snapInput = useRef<HTMLInputElement>(null);

  const brain = useBrain(id);

  const [narrate, setNarrate] = useState(false);

  // Sutra: the reader's own threads on the fore-edge, today's soft stop, the paper
  const [threads, setThreads] = useState<LooseThread[]>([]);
  const [stopAt, setStopAt] = useState<{ chapter: number; page: number } | null>(null);
  const [paper, setPaper] = useState<"night" | "day">("night");
  useEffect(() => {
    const saved = local.get<"night" | "day" | null>("paper", null);
    queueMicrotask(() => setPaper(saved ?? "night"));
  }, []);
  function togglePaper() {
    const next = paper === "night" ? "day" : "night";
    setPaper(next);
    local.set("paper", next);
  }

  // ---------- Load book and restore the reader's spot ----------
  useEffect(() => {
    api
      .book(id)
      .then((b) => {
        setBook(b);
        local.set(`book:${id}`, b);
        const spot = local.spot(id);
        const savedLang = local.get<string>(`lang:${id}`, b.language);
        setListenLang(savedLang);
        setPace(local.get<number>("pace", 1));
        // arriving from Today or a pulled thread
        const q = new URLSearchParams(window.location.search);
        const stop = q.get("stop")?.split(":").map(Number);
        if (stop && stop.length === 2 && !stop.some(Number.isNaN)) setStopAt({ chapter: stop[0], page: stop[1] });
        const talk = q.get("talk");
        if (talk) setTimeout(() => {
          setTalkWho({ name: talk, n: Date.now() });
          setPanel("talk");
        }, 500);
        const at = q.get("at");
        if (q.get("thread") && q.get("q")) {
          const kind = q.get("thread")!.split(":")[0];
          setTimeout(() => {
            showToast(`“${q.get("q")}”`, "glow");
            if (kind === "pin") setPanel("hmm");
            else if (kind === "knot") setPanel("envelopes");
          }, 600);
        }
        if (at && spot && Number(at) <= spot.position) {
          const loc = locate(b, Number(at));
          setChapter(loc.chapter);
          setPageNo(loc.page);
        } else if (spot && spot.chapter < b.toc.length) {
          setChapter(spot.chapter);
          setPageNo(Math.min(spot.page, Math.max(b.toc[spot.chapter].pages - 1, 0)));
          if (q.get("recap") || (Date.now() - spot.at > AWAY_MS && spot.position > b.toc[Math.min(1, b.toc.length - 1)].start))
            setPreviously(true);
        } else {
          setChapter(b.toc.length > 1 ? 1 : 0); // skip front matter when there is a chapter 1
        }
      })
      .catch((e) => setFatal(errorText(e, "Couldn't open this book.")));
    api.languages().then(setLanguages).catch(() => {});
  }, [id, showToast]);

  // ---------- Load the page ----------
  useEffect(() => {
    if (!book) return;
    let off = false;
    voice.stop();
    castClips.current = null;
    queueMicrotask(() => {
      if (off) return;
      setTranslated("");
      setSpeaker(null);
      setPageError("");
    });
    api
      .page(id, chapter, pageNo)
      .then((p) => {
        if (off) return;
        setPage(p);
        window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
      })
      .catch((e) => !off && setPageError(errorText(e)));
    return () => {
      off = true;
    };
  }, [id, book, chapter, pageNo, voice, reduce]);

  const position = page
    ? page.passages[page.passages.length - 1].start + page.passages[page.passages.length - 1].sentences.length - 1
    : 0;
  const pageText = useMemo(() => (page ? page.passages.map((p) => p.sentences.join(" ")).join("\n\n") : ""), [page]);

  // Save the spot.
  useEffect(() => {
    if (page && page.chapter === chapter && page.page === pageNo)
      local.setSpot(id, { chapter, page: pageNo, position, at: Date.now() });
  }, [id, page, chapter, pageNo, position]);

  // ---------- Voice ----------
  useEffect(() => {
    voice.subscribe(setSpeaking, (i) => setSpeaker(castClips.current?.[i]?.speaker ?? null));
    return () => voice.stop();
  }, [voice]);

  async function listen() {
    if (!page || !book) return;
    if (speaking) {
      voice.stop();
      return;
    }
    setPreparing(true);
    setListenOpen(false);
    try {
      // Full cast first (fiction), plain narrator as a fallback.
      if (castAvailable.current) {
        try {
          const { clips } = await companionApi.castAudio(id, chapter, pageNo, listenLang);
          if (clips?.length) {
            castClips.current = clips;
            if (listenLang !== book.language) setTranslated(clips.map((c) => c.text).join(" "));
            voice.play(clips.map((c) => c.audio));
            return;
          }
        } catch (e) {
          if (isComingSoon(e)) castAvailable.current = false;
          else throw e;
        }
      }
      castClips.current = null;
      const res = await api.readAloud(pageText, listenLang, book.language, pace);
      if (listenLang !== book.language) setTranslated(res.text);
      voice.play(res.audios);
    } catch (e) {
      showToast(errorText(e, "Couldn't read this page aloud."));
    } finally {
      setPreparing(false);
    }
  }

  // ---------- The living page: one annotations call per page ----------
  useEffect(() => {
    queueMicrotask(() => {
      setQuiet(local.get<boolean>("quietPage", false));
      setTalkedOnce(local.get<boolean>("talkedOnce", false));
    });
  }, []);
  useEffect(() => {
    if (!page) return;
    let off = false;
    queueMicrotask(() => {
      if (off) return;
      setOpenEnt(null);
      setPonderOpen(false);
      setTurnKey((k) => k + 1);
    });
    livingApi
      .annotations(id, page, position)
      .then((a) => {
        if (off) return;
        setAnn(a);
        void loadImpressions(position);
        // Today lights its room from where the reader left off
        local.set(`lastRoom:${id}`, { scene: a.scene, present: a.present.map((p) => p.name).slice(0, 4), chapter: page.chapter_title, at: Date.now() });
      })
      .catch(() => !off && setAnn({ scene: NEUTRAL_SCENE, entities: [], present: [], ponder: null, wisp: null }));
    return () => {
      off = true;
    };
    // once per page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page]);

  const scene = ann?.scene ?? NEUTRAL_SCENE;
  const atmosphere = useAtmosphere(ann ? scene : null, speaking);
  function toggleMusic() {
    atmosphere.toggle();
  }
  function toggleQuiet() {
    const v = !quiet;
    setQuiet(v);
    local.set("quietPage", v);
    showToast(v ? "Quiet page: names, wisps and stops rest." : "The page is alive again.");
  }

  // the ponder stop already answered in this chapter never asks twice
  const ponder = useMemo(() => {
    if (!ann?.ponder || quiet || !page) return null;
    return local.get<boolean>(`pondered:${id}:${page.chapter}`, false) ? null : ann.ponder;
  }, [ann, quiet, id, page]);
  // one invitation at a time: a pondering stop silences the wisp on its page
  const wisp: Wisp | null = !quiet && !ponder ? (ann?.wisp ?? null) : null;

  // where the margin things sit, beside their passages
  useEffect(() => {
    if (!ann) return;
    const t = setTimeout(() => {
      const leaf = leafRef.current?.getBoundingClientRect().top ?? 0;
      const at = (start?: number) => {
        const el = start != null ? passageEls.current.get(start) : undefined;
        return el ? el.getBoundingClientRect().top - leaf : null;
      };
      setOffsets({ wisp: wisp ? (at(wisp.anchor_passage) ?? 40) : null, ponder: ponder ? at(ponder.passage_start) : null });
    }, 120);
    return () => clearTimeout(t);
  }, [ann, wisp, ponder]);

  // the stop opens when the reader reaches the passage and stays a moment
  useEffect(() => {
    if (!ponder) return;
    const el = passageEls.current.get(ponder.passage_start);
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting && e.intersectionRatio > 0.6) timer ??= setTimeout(() => setPonderOpen(true), 1800);
        else if (timer) {
          clearTimeout(timer);
          timer = null;
        }
      },
      { threshold: [0, 0.6, 1] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [ponder, turnKey]);

  function closePonder(kind: "answer" | "seal" | "skip", text = "") {
    if (!page || !ponder) return;
    local.set(`pondered:${id}:${page.chapter}`, true);
    track(id, kind === "skip" ? "ponder_skip" : "ponder_answer", position, { question: ponder.question, text, sealed: kind === "seal" });
    if (kind !== "skip") local.set(`lastThought:${id}`, { question: ponder.question, text });
    if (kind === "seal") void seal(ponder.question, text, 60).catch(() => {});
    if (kind === "skip") setPonderOpen(false);
    else setTimeout(() => setPonderOpen(false), 2600);
  }

  function talkTo(name: string) {
    setOpenEnt(null);
    setTalkWho((prev) => ({ name, n: (prev?.n ?? 0) + 1 }));
    openPanel("talk");
  }

  // ---------- Reading sessions (reading tools, stats and Today need them) ----------
  useReadingTracker(book ? id : null, position, { active: Boolean(page) });
  const sessionStarted = useRef(false);
  const lastPos = useRef(0);
  useEffect(() => {
    if (!page) return;
    lastPos.current = position;
    if (!sessionStarted.current) {
      sessionStarted.current = true;
      void readingApi.session(id, position, "start").catch(() => {});
    } else void readingApi.session(id, position, "progress").catch(() => {});
    // one call per page turn
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, page?.chapter, page?.page]);
  useEffect(
    () => () => {
      if (sessionStarted.current) void readingApi.session(id, lastPos.current, "end").catch(() => {});
    },
    [id],
  );
  // Cliff bookmark: when listening stops, remember the beat so the return can resume one beat earlier
  const wasSpeaking = useRef(false);
  useEffect(() => {
    if (wasSpeaking.current && !speaking) void saveCliff(id, lastPos.current);
    wasSpeaking.current = speaking;
  }, [speaking, id]);

  // ---------- Threads on the fore-edge: pins, knots, the book's open questions ----------
  const [furthest, setFurthest] = useState(0);
  useEffect(() => {
    if (!page || !book) return;
    // the fore-edge lights everything up to the furthest point read, not just this page
    const spot = local.spot(id);
    const prevFurthest = local.get<number>(`furthest:${id}`, 0);
    const at = Math.max(prevFurthest, position, spot?.position ?? 0);
    local.set(`furthest:${id}`, at);
    queueMicrotask(() => setFurthest(at));
    let off = false;
    void Promise.all([
      companionApi.pins(id, at).catch(() => [] as Pin[]),
      companionApi.envelopes(id, at).catch(() => [] as Envelope[]),
      worldApi.brainView(id, at).catch(() => null),
    ]).then(([p, e, v]) => {
      // warm the Brain tab's web and map in the background (built once per chapter, then cached)
      void fictionApi.relations(id, at).catch(() => {});
      void fictionApi.map(id, at).catch(() => {});
      if (off) return;
      setThreads(threadsFrom(p, e, v?.threads ?? [], book));
      if (v) setCounts({ people: v.people.length, places: v.places.length, open: v.threads.filter((t) => !t.resolved).length });
      if (p.length) setPins(p);
      if (e.length) setEnvelopes(e);
    });
    return () => {
      off = true;
    };
    // refresh at chapter changes (breath marks), and when pins/knots change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, book, page?.chapter, pins.length, envelopes.length]);

  // ---------- Pins: chime when the book answers one ----------
  const refreshPins = useCallback(
    async (pos: number, announce: boolean) => {
      try {
        const list = await companionApi.pins(id, pos);
        setPins((prev) => {
          if (announce) {
            const newly = list.filter((p) => p.answered && !prev.find((q) => q.id === p.id)?.answered);
            if (newly.length) {
              chime();
              showToast(`The book just answered your question: “${newly[0].question}”`, "glow");
            }
          }
          return list;
        });
      } catch (e) {
        if (isComingSoon(e)) setPinsSoon(true);
      }
    },
    [id, showToast],
  );

  useEffect(() => {
    if (!page) return;
    if (pins.some((p) => !p.answered)) queueMicrotask(() => void refreshPins(position, true));
    // only re-check when the page changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.chapter, page?.page]);

  async function addPin(question: string) {
    const pin = await companionApi.pin(id, question, position);
    setPins((p) => [...p, pin]);
  }

  // ---------- Envelopes: crack open when the book resolves one ----------
  const refreshEnvelopes = useCallback(
    async (pos: number, announce: boolean) => {
      setEnvStatus((s) => (s === "soon" ? s : "loading"));
      try {
        const list = await companionApi.envelopes(id, pos);
        setEnvelopes((prev) => {
          if (announce) {
            const opened = list.find(
              (e) => e.status === "opened" && prev.find((p) => p.id === e.id)?.status === "sealed",
            );
            if (opened) {
              crack();
              setReveal(opened);
            }
          }
          return list;
        });
        setEnvStatus("idle");
      } catch (e) {
        if (isComingSoon(e)) setEnvStatus("soon");
        else {
          setEnvError(errorText(e));
          setEnvStatus("error");
        }
      }
    },
    [id],
  );

  async function seal(question: string, guess: string, confidence: number) {
    const env = await companionApi.seal(id, question, guess, confidence / 100, position);
    crack();
    setEnvelopes((list) => [env, ...list]);
    setComposing(false);
    showToast("Sealed. The book will open it when it knows.", "glow");
  }

  // ---------- Navigation ----------
  const goTo = useCallback(
    (c: number, p: number) => {
      if (!book) return;
      const ch = Math.max(0, Math.min(c, book.toc.length - 1));
      setInterlude(null);
      setChapter(ch);
      setPageNo(Math.max(0, Math.min(p, book.toc[ch].pages - 1)));
      setPanel(null);
    },
    [book],
  );

  const go = useCallback(
    (delta: number) => {
      if (!page || !book) return;
      if (interlude !== null) {
        if (delta > 0 && interlude + 1 < book.toc.length) goTo(interlude + 1, 0);
        else if (delta < 0) setInterlude(null);
        return;
      }
      const next = pageNo + delta;
      if (next >= 0 && next < page.pages_in_chapter) setPageNo(next);
      else if (delta > 0) setInterlude(chapter); // breath mark between chapters
      else if (chapter > 0) {
        setChapter(chapter - 1);
        setPageNo(Math.max(book.toc[chapter - 1].pages - 1, 0));
      }
    },
    [page, book, interlude, pageNo, chapter, goTo],
  );

  // ---------- Panels ----------
  const openPanel = useCallback(
    (p: Panel) => {
      setListenOpen(false);
      setPanel((cur) => (cur === p ? null : p));
      setCmdOpen(false);
      if ((p === "brain" || p === "talk") && page) void brain.load(page.chapter, position);
      if (p === "talk") {
        local.set("talkedOnce", true);
        setTalkedOnce(true);
      }
      if (p === "envelopes") void refreshEnvelopes(position, true);
      if (p === "hmm" && !pins.length) void refreshPins(position, false);
    },
    [page, position, brain, refreshEnvelopes, refreshPins, pins.length],
  );

  async function snap(file: File) {
    setSnapping(true);
    setPanel(null);
    try {
      const m = await companionApi.positionFromPhoto(id, file);
      goTo(m.chapter, m.page);
      showToast(`Found your page: ${m.chapter_title}, page ${m.page + 1}.`, "glow");
    } catch (e) {
      showToast(isComingSoon(e) ? "Snap-to-page is coming soon." : errorText(e, "Couldn't find that page."));
    } finally {
      setSnapping(false);
    }
  }

  // ---------- Keyboard ----------
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target;
      if ((t instanceof Element && t.closest("input, textarea, select, [contenteditable=true]")) || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((panel && panel !== "brain" && panel !== "lens") || previously || reveal || cmdOpen) return;
      const k = e.key.toLowerCase();
      if (k === "escape" && panel) {
        setPanel(null);
        e.preventDefault();
        return;
      }
      if (k === "arrowright" || k === "pagedown") go(1);
      else if (k === "arrowleft" || k === "pageup") go(-1);
      else if (k === "a") openPanel("ask");
      else if (k === "b") router.push(`/read/${id}/brain`);
      else if (k === "h") openPanel("hmm");
      else if (k === "t") openPanel("talk");
      else if (k === "e") openPanel("envelopes");
      else if (k === "r") setPreviously(true);
      else if (k === "p") snapInput.current?.click();
      else if (k === "l") void listen();
      else if (k === "m") toggleMusic();
      else if (k === "q") toggleQuiet();
      else if (k === "o") openPanel("lens");
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Dim the control bar while reading; bring it back on movement.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 3500);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    window.addEventListener("touchstart", wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", wake);
      window.removeEventListener("touchstart", wake);
    };
  }, []);

  // ---------- "/" command bar: ask, jump, lenses, commands ----------
  const pickPhoto = useCallback(() => snapInput.current?.click(), []);
  const openCmd = useCallback(() => setCmdOpen(true), []);
  useSlashKey(openCmd, !previously && !reveal);

  const showLayer = useCallback(
    (l: Layer) => {
      setBrainLayers((s) => ({ ...s, [l]: true }));
      if (panel !== "brain") openPanel("brain");
    },
    [panel, openPanel],
  );

  const commands: Command[] = useMemo(() => {
    if (!book) return [];
    const list: Command[] = [
      { id: "ask", label: "Ask about this page", group: "Ask", icon: <MessageCircleQuestion size={15} />, shortcut: "A", run: () => openPanel("ask") },
      { id: "hmm", label: "Pin a question (hmm)", group: "Ask", icon: <span className="font-serif text-[13px] italic">hm</span>, shortcut: "H", keywords: "pin wonder", run: () => openPanel("hmm") },
      { id: "talk", label: "Talk to a character", group: "Ask", icon: <MessagesSquare size={15} />, shortcut: "T", keywords: "voice chat persona", run: () => openPanel("talk") },
      ...(Object.keys(LAYER_LABEL) as Layer[]).map((l) => ({
        id: `layer-${l}`,
        label: `Show ${LAYER_LABEL[l].toLowerCase()}`,
        group: "Lenses",
        keywords: "brain layer panel who",
        icon: <span className="h-2 w-2 rounded-full" style={{ background: LAYER_COLOR[l] }} />,
        run: () => showLayer(l),
      })),
      { id: "brain", label: "Book Brain", group: "Lenses", icon: <Brain size={15} />, shortcut: "B", run: () => openPanel("brain") },
      { id: "lens", label: "Lenses for this chapter", group: "Lenses", icon: <Layers3 size={15} />, shortcut: "O", keywords: "traits features blocks", run: () => openPanel("lens") },
      { id: "listen", label: speaking ? "Stop reading aloud" : "Listen to this page", group: "Commands", icon: <Headphones size={15} />, shortcut: "L", keywords: "audio voice cast bulbul", run: () => void listen() },
      { id: "narrate", label: "Listen with highlighting", group: "Commands", icon: <Headphones size={15} />, keywords: "read along synced sentence", run: () => setNarrate(true) },
      { id: "music", label: atmosphere.on ? "Sound of the room off" : "Sound of the room on", group: "Commands", icon: <Music2 size={15} />, shortcut: "M", keywords: "music soundscape bgm ambience", run: toggleMusic },
      { id: "quiet", label: quiet ? "Wake the page (names, wisps, stops)" : "Quiet page (rest names, wisps, stops)", group: "Commands", icon: <Sparkle size={15} />, shortcut: "Q", keywords: "calm distraction focus", run: toggleQuiet },
      { id: "brain-tab", label: "Open the Book Brain (graph, map, timeline)", group: "Lenses", icon: <Brain size={15} />, keywords: "3d graph relationships map places timeline", run: () => router.push(`/read/${id}/brain`) },
      { id: "recap", label: "Previously in…", group: "Commands", icon: <History size={15} />, shortcut: "R", keywords: "recap summary", run: () => setPreviously(true) },
      { id: "env", label: "Sealed envelopes", group: "Commands", icon: <Mail size={15} />, shortcut: "E", keywords: "prediction guess", run: () => openPanel("envelopes") },
      { id: "snap", label: "Snap the paper page you're on", group: "Commands", icon: <Camera size={15} />, shortcut: "P", keywords: "photo camera find", run: pickPhoto },
      { id: "menu", label: "Export, language and more", group: "Commands", icon: <Ellipsis size={15} />, keywords: "epub pdf translate", run: () => openPanel("menu") },
      {
        id: "large",
        label: "Toggle large text",
        group: "Commands",
        icon: <Type size={15} />,
        keywords: "accessibility font",
        run: () => {
          const v = !local.get<boolean>("largeText", false);
          local.set("largeText", v);
          document.documentElement.dataset.largeText = String(v);
        },
      },
      { id: "today", label: "Today", group: "Go to", icon: <Compass size={15} />, run: () => router.push("/") },
      { id: "library", label: "Library", group: "Go to", icon: <BookOpen size={15} />, run: () => router.push("/library") },
    ];
    for (const c of book.toc)
      // the closures in `list` read refs only when a command runs (an event), never during render
      // eslint-disable-next-line react-hooks/refs
      list.push({
        id: `ch-${c.index}`,
        label: c.title,
        hint: `${c.pages} pages`,
        group: "Jump to chapter",
        keywords: `chapter ${c.index} jump go`,
        icon: <span className="readout text-[10px]">{c.index}</span>,
        run: () => goTo(c.index, 0),
      });
    return list;
    // listen/toggleMusic are recreated every render; the list only needs to follow these values
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book, speaking, atmosphere.on, quiet, openPanel, goTo, showLayer, router, pickPhoto]);

  function onVoiceCommand(c: CommandResult) {
    setCmdOpen(false);
    const intent = c.intent as string;
    if (intent === "next_page") go(1);
    else if (intent === "prev_page") go(-1);
    else if (intent === "who_is") showLayer("people");
    else if (intent.includes("ask")) {
      setAskSeed({ q: c.args.question ?? c.args.query ?? c.heard, n: Date.now() });
      setPanel("ask");
    } else if (intent.includes("listen") || intent.includes("read")) void listen();
    else if (intent.includes("recap")) setPreviously(true);
    else if (intent.includes("pin")) openPanel("hmm");
    if (c.say) showToast(c.say);
  }

  // ---------- Render ----------
  if (fatal)
    return (
      <main className="grid flex-1 place-items-center p-10">
        <div className="max-w-md space-y-4 text-center">
          <ErrorNote>{fatal}</ErrorNote>
          <Link href="/" className="text-sm text-glow">
            Back to the library
          </Link>
        </div>
      </main>
    );
  if (!book)
    return (
      <main className="grid flex-1 place-items-center">
        <span className="label breathe">Opening your book</span>
      </main>
    );

  const toc = book.toc;
  const langName = (code: string) => languages.find((l) => l.code === code)?.name ?? code;
  const otherLanguage = listenLang !== book.language;
    const pinCount = pins.filter((p) => !p.answered).length;

  return (
    <main
      className={cx("relative isolate flex-1 transition-colors duration-500", paper === "day" ? "paper-day" : "paper-night", quiet && "quiet-page")}
      style={{ ["--rim" as string]: rimColour(scene) }}
    >
      <AmbientRoom scene={scene} quiet={quiet} paper={paper} />
      {/* Top: thin instrument status line */}
      <header
        className={cx(
          "fixed inset-x-0 top-0 z-30 flex h-11 items-center justify-between gap-3 border-b border-transparent px-4 transition-all duration-700 sm:px-6",
          idle && !panel ? "opacity-0" : "opacity-100",
          !idle && "border-line bg-ink/60 backdrop-blur-xl",
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-text-3 transition hover:text-text" aria-label="Back to Today">
            <ArrowLeft size={15} />
          </Link>
          <span className="readout hidden max-w-[28vw] truncate text-text-2 sm:inline">{book.title}</span>
          <span className="hidden h-3 w-px bg-line-2 sm:block" />
          <span className="readout max-w-[40vw] truncate text-text-3">
            {interlude !== null ? toc[interlude].title : page?.chapter_title ?? toc[chapter]?.title}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {ann && (scene.place || scene.light.label) && (
            <span className="readout hidden items-center gap-1.5 text-text-3 md:flex" title="The room follows the scene">
              {atmosphere.playing && <EmberDot />}
              <span className="max-w-[22vw] truncate">
                {[scene.light.label, scene.place].filter(Boolean).join(" · ")}
              </span>
            </span>
          )}
          <span className="readout text-text-2">
            {interlude !== null
              ? "breath mark"
              : page
                ? page.pages_in_chapter - page.page - 1 > 0
                  ? `${page.pages_in_chapter - page.page - 1} page${page.pages_in_chapter - page.page - 1 === 1 ? "" : "s"} to the chapter's end`
                  : "last page of the chapter"
                : ""}
          </span>
          <button
            onClick={togglePaper}
            className="text-text-3 transition hover:text-text"
            aria-label={paper === "night" ? "Switch to day paper" : "Switch to night ink"}
            title={paper === "night" ? "Day paper" : "Night ink"}
          >
            {paper === "night" ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button
            onClick={openCmd}
            className="glass hidden items-center gap-2 rounded-full px-3 py-1 text-xs text-text-3 transition hover:text-text-2 sm:flex"
            aria-label="Ask or jump to (/)"
          >
            <Search size={12} /> Ask or jump to… <Kbd>/</Kbd>
          </button>
          <button onClick={openCmd} className="text-text-3 sm:hidden" aria-label="Ask or jump to">
            <Search size={16} />
          </button>
        </div>
      </header>
      {/* Progress to the next breath mark (the chapter's end), never % of the whole book */}
      <div className={cx("fixed inset-x-0 top-0 z-30 h-px bg-white/[0.06] transition-opacity duration-700", idle && !panel ? "opacity-50" : "opacity-100")} aria-hidden>
        <div
          className="h-px bg-glow shadow-[0_0_8px_var(--glow)] transition-all duration-700"
          style={{ width: `${page ? ((page.page + 1) / Math.max(page.pages_in_chapter, 1)) * 100 : 0}%` }}
        />
      </div>
      <ForeEdge
        book={book}
        position={Math.max(position, furthest)}
        threads={threads}
        paper={paper}
        stop={stopAt ? (toc[stopAt.chapter]?.start ?? 0) + Math.round(((toc[stopAt.chapter]?.end ?? 0) - (toc[stopAt.chapter]?.start ?? 0)) * ((stopAt.page + 1) / Math.max(toc[stopAt.chapter]?.pages ?? 1, 1))) : null}
        onJump={(p) => {
          const loc = locate(book, p);
          goTo(loc.chapter, loc.page);
        }}
      />

      {/* Page turn zones */}
      {interlude === null && (
        <>
          <button
            onClick={() => go(-1)}
            aria-label="Previous page"
            className="group fixed top-1/2 left-0 z-20 hidden h-40 w-16 -translate-y-1/2 place-items-center text-text-3 opacity-0 transition hover:opacity-100 focus-visible:opacity-100 md:grid"
          >
            <ChevronLeft size={22} />
          </button>
          <button
            onClick={() => go(1)}
            aria-label="Next page"
            className="group fixed top-1/2 right-0 z-20 hidden h-40 w-16 -translate-y-1/2 place-items-center text-text-3 opacity-0 transition hover:opacity-100 focus-visible:opacity-100 md:grid"
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}

      {/* The page */}
      <PresenceRail present={quiet ? [] : (ann?.present ?? [])} speaking={speaking ? speaker : null} onTalk={talkTo} firstTime={!talkedOnce} />
      <div className={cx("relative z-10 mx-auto px-3 pt-20 pb-56 sm:px-6", translated ? "max-w-6xl" : "max-w-[44rem]")}>
        <AnimatePresence mode="wait">
          {interlude !== null ? (
            <motion.div key={`interlude-${interlude}`} exit={{ opacity: 0 }} className={cx(paper === "day" && "paper-night rounded-3xl px-6")}>
              <Interlude
                bookId={id}
                chapter={interlude}
                chapterTitle={toc[interlude].title}
                nextTitle={interlude + 1 < toc.length ? toc[interlude + 1].title : null}
                position={position}
                chapters={toc.length}
                language={listenLang}
                onContinue={() => goTo(interlude + 1, 0)}
              />
            </motion.div>
          ) : pageError ? (
            <ErrorNote key="err" onRetry={() => goTo(chapter, pageNo)}>
              {pageError}
            </ErrorNote>
          ) : !page ? (
            <div key="loading" className="space-y-4 pt-10">
              {[0, 1, 2, 3, 4].map((i) => (
                <div key={i} className="shimmer h-4 rounded" style={{ width: `${92 - i * 7}%` }} />
              ))}
            </div>
          ) : (
            <motion.article
              key={`${page.chapter}-${page.page}`}
              ref={leafRef}
              initial={{ opacity: 0, y: reduce ? 0 : 10, filter: reduce ? "none" : "blur(3px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: reduce ? 0 : -6, filter: reduce ? "none" : "blur(2px)" }}
              transition={{ duration: 0.6, ease }}
              className="leaf px-6 py-10 sm:px-12 sm:py-14"
            >
              {!reduce && <div key={turnKey} className="leaf-sweep" aria-hidden />}
              <WispEmber
                wisp={wisp}
                top={offsets.wisp}
                onOpen={(w) => track(id, "wisp_open", position, { kind: w.kind })}
                onDismiss={(w) => track(id, "wisp_ignore", position, { kind: w.kind })}
              />
              <AnimatePresence>
                {ponderOpen && ponder && (
                  <PonderCard
                    key={ponder.passage_start}
                    ponder={ponder}
                    top={offsets.ponder}
                    language={listenLang}
                    onAnswer={(t) => closePonder("answer", t)}
                    onSeal={(t) => closePonder("seal", t)}
                    onSkip={() => closePonder("skip")}
                  />
                )}
              </AnimatePresence>
              <div className="mb-10">
                <div className="flex items-center justify-between gap-4">
                  <span className="label">{page.page === 0 ? "a new chapter" : `page ${page.page + 1} of ${page.pages_in_chapter}`}</span>
                  {scene.place && <span className="label truncate text-right normal-case tracking-[0.08em]">{scene.place}</span>}
                </div>
                {page.page === 0 ? (
                  <h1 className="chrome display mt-4 text-[2.4rem] leading-none font-semibold uppercase sm:text-5xl">{page.chapter_title.replace(/\.$/, "")}</h1>
                ) : (
                  <h1 className="mt-2 font-serif text-base text-[var(--paper-ink-2)] italic">{page.chapter_title}</h1>
                )}
              </div>
              <div className={cx("grid gap-12", translated && "lg:grid-cols-2")}>
                <div className="prose-book" lang={book.language.slice(0, 2)}>
                  <LivingText
                    page={page}
                    entities={quiet ? [] : (ann?.entities ?? [])}
                    ponder={ponder}
                    dimAfter={ponderOpen}
                    openId={openEnt?.entity.id ?? null}
                    calling={impressions.filter((m) => m.revisit && !m.revisited).map((m) => m.character)}
                    speaking={speaking ? speaker : null}
                    onName={(entity, el) => {
                      setOpenEnt((cur) => (cur?.entity.id === entity.id ? null : { entity, el }));
                      track(id, "linger", position, { entity: entity.name, kind: entity.kind, via: "name" });
                    }}
                    passageRef={(start, el) => {
                      if (el) passageEls.current.set(start, el);
                      else passageEls.current.delete(start);
                    }}
                  />
                </div>
                {translated && (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="prose-book border-t border-line pt-8 opacity-80 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-12"
                    lang={listenLang.slice(0, 2)}
                    aria-label={`Translation in ${langName(listenLang)}`}
                  >
                    <div className="label mb-4">{langName(listenLang)}</div>
                    {translated.split(/\n\n+/).map((t, i) => (
                      <p key={i}>{t}</p>
                    ))}
                  </motion.div>
                )}
              </div>
              {stopAt && stopAt.chapter === page.chapter && stopAt.page === page.page && (
                <div className="mt-14 flex flex-col items-center gap-3 text-center">
                  <span className="h-px w-24 bg-gradient-to-r from-transparent via-glow to-transparent shadow-[0_0_8px_var(--glow)]" />
                  <p className="font-serif text-lg text-[var(--paper-ink)] italic">Your sitting ends here.</p>
                  <div className="flex gap-2">
                    <button onClick={() => router.push("/")} className="rounded-full border border-current/20 px-4 py-1.5 text-sm text-[var(--paper-ink-2)] hover:text-[var(--paper-ink)]">
                      Stop here
                    </button>
                    <button onClick={() => { setStopAt(null); go(1); }} className="rounded-full px-4 py-1.5 text-sm text-glow hover:underline">
                      One more scene
                    </button>
                  </div>
                </div>
              )}
              {page.page + 1 === page.pages_in_chapter && (
                <div className="mt-16 flex justify-center">
                  <button onClick={() => go(1)} className="label inline-flex items-center gap-2 hover:text-glow">
                    <Sparkle size={11} /> end of chapter <ChevronRight size={12} />
                  </button>
                </div>
              )}
            </motion.article>
          )}
        </AnimatePresence>
      </div>

      {/* Speaker caption while the cast reads */}
      <AnimatePresence>
        {speaking && speaker && (
          <motion.div
            key={speaker}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="fixed bottom-[5.5rem] left-1/2 z-30 -translate-x-1/2 rounded-full border border-line bg-ink-2/85 px-3 py-1 font-serif text-sm text-glow-2 italic backdrop-blur"
          >
            {speaker}
          </motion.div>
        )}
      </AnimatePresence>

      <PresenceCard
        entity={openEnt?.entity ?? null}
        anchor={openEnt?.el ?? null}
        pinsAbout={openEnt ? pins.filter((p) => !p.answered && p.question.toLowerCase().includes(openEnt.entity.name.split(" ").pop()!.toLowerCase())).map((p) => p.question) : []}
        onClose={() => setOpenEnt(null)}
        onTalk={talkTo}
        onAsk={(q) => {
          setOpenEnt(null);
          setAskSeed({ q, n: Date.now() });
          setPanel("ask");
        }}
        onPin={(q) => {
          void addPin(q).then(() => showToast("Pinned. The book will tell you when it answers.", "glow"));
        }}
        bookId={id}
        position={position}
        impression={openEnt ? (impressions.find((m) => sameName(m.character, openEnt.entity.name)) ?? null) : null}
        onImpression={() => void loadImpressions(position)}
      />
      {/* live readouts in the corners: the room and the Brain, felt without opening anything */}
      <div
        className={cx(
          "pointer-events-none fixed bottom-6 left-6 z-20 hidden items-center gap-2 font-mono text-[11px] text-text-3 transition-opacity duration-700 lg:flex",
          idle && !speaking ? "opacity-40" : "opacity-100",
        )}
      >
        <span className={cx("h-1.5 w-1.5 rounded-full", atmosphere.playing ? "bg-glow shadow-[0_0_8px_var(--glow)] breathe" : "bg-text-3")} />
        <span>{atmosphere.playing ? (scene.light.label || "the room") : "tap anywhere for sound"}</span>
        {ann && <span className="text-text-3/60">· {scene.mood}</span>}
      </div>
      {counts && (
        <Link
          href={`/read/${id}/brain`}
          className={cx(
            "fixed right-16 bottom-6 z-20 hidden items-center gap-3 font-mono text-[11px] text-text-3 transition-opacity duration-700 hover:text-text-2 lg:flex",
            idle && !speaking ? "opacity-40" : "opacity-100",
          )}
          title="Open the Book Brain"
        >
          <span><span className="text-text-2 tabular-nums">{counts.people}</span> people met</span>
          <span className="h-3 w-px bg-line-2" />
          <span><span className="text-text-2 tabular-nums">{counts.places}</span> places</span>
          <span className="h-3 w-px bg-line-2" />
          <span><span className="text-glow-2 tabular-nums">{counts.open}</span> open threads</span>
        </Link>
      )}
      <Toast toast={toast} onClose={clearToast} />

      {/* Listen settings popover */}
      <AnimatePresence>
        {listenOpen && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.25, ease }}
            className="glass fixed bottom-24 left-1/2 z-40 w-72 -translate-x-1/2 space-y-4 rounded-2xl p-5"
          >
            <label className="block">
              <span className="label">Listen in</span>
              <select
                value={listenLang}
                onChange={(e) => {
                  setListenLang(e.target.value);
                  local.set(`lang:${id}`, e.target.value);
                  setTranslated("");
                }}
                className="mt-2 block w-full rounded-lg border border-line-2 bg-ink px-3 py-2 text-sm text-text"
              >
                {(languages.length ? languages : [{ code: book.language, name: langName(book.language) }]).map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.name}
                    {l.code === book.language ? " (original)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="label flex justify-between">
                <span>Speed</span>
                <span className="text-glow">{pace.toFixed(1)}×</span>
              </span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.1}
                value={pace}
                onChange={(e) => {
                  setPace(Number(e.target.value));
                  local.set("pace", Number(e.target.value));
                }}
                className="mt-2 w-full"
                aria-label="Speed"
              />
            </label>
            {otherLanguage && <p className="text-xs text-text-3">The translation appears beside the original while you listen.</p>}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Control bar */}
      <nav
        aria-label="Reader controls"
        className={cx(
          "glass fixed bottom-5 left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-0.5 rounded-full p-1.5 transition-opacity duration-700 hover:opacity-100 focus-within:opacity-100",
          idle && !speaking && !preparing ? "opacity-25" : "opacity-100",
        )}
      >
        <select
          aria-label="Chapter"
          value={interlude ?? chapter}
          onChange={(e) => goTo(Number(e.target.value), 0)}
          className="hidden max-w-36 cursor-pointer appearance-none truncate rounded-full bg-transparent px-3 py-2 text-xs text-text-2 hover:bg-surface-2 hover:text-text sm:block"
        >
          {toc.map((c) => (
            <option key={c.index} value={c.index} className="bg-ink-2">
              {c.title.slice(0, 48)}
            </option>
          ))}
        </select>
        <span className="mx-1 hidden h-5 w-px bg-line sm:block" />

        <button
          onClick={() => void listen()}
          disabled={preparing || !page || interlude !== null}
          aria-label={speaking ? "Stop reading aloud (L)" : `Listen in ${langName(listenLang)} (L)`}
          className={cx(
            "inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm transition disabled:opacity-50",
            speaking ? "bg-glow text-ink" : "text-text hover:bg-surface-2",
          )}
        >
          {preparing ? (
            <Dots label="" />
          ) : speaking ? (
            <Square size={13} fill="currentColor" />
          ) : (
            <Headphones size={16} />
          )}
          <span className="hidden sm:inline">{preparing ? "Preparing" : speaking ? "Stop" : "Listen"}</span>
        </button>
        <button
          onClick={() => setListenOpen((o) => !o)}
          aria-label="Listening language and speed"
          aria-expanded={listenOpen}
          className="h-10 rounded-full px-2.5 font-mono text-[10px] tracking-wider text-text-3 uppercase transition hover:bg-surface-2 hover:text-text"
        >
          {listenLang.slice(0, 2)} · {pace.toFixed(1)}×
        </button>
        <BarButton label={atmosphere.on ? "Sound of the room: on" : "Sound of the room: off"} shortcut="M" active={atmosphere.playing} onClick={toggleMusic}>
          <Music2 size={16} className={atmosphere.playing ? "breathe" : ""} />
        </BarButton>

        <span className="mx-1 h-5 w-px bg-line" />

        <BarButton label="Ask" shortcut="A" active={panel === "ask"} onClick={() => openPanel("ask")}>
          <MessageCircleQuestion size={17} />
        </BarButton>
        <BarButton label="Hmm, pin a question" shortcut="H" active={panel === "hmm"} onClick={() => openPanel("hmm")}>
          <span className="font-serif text-[15px] italic">hm</span>
          {pinCount > 0 && (
            <span className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-glow" aria-label={`${pinCount} open pins`} />
          )}
        </BarButton>
        <BarButton label="Talk to a character" shortcut="T" active={panel === "talk"} onClick={() => openPanel("talk")}>
          <MessagesSquare size={16} />
        </BarButton>
        <Link
          href={`/read/${id}/brain`}
          aria-label="Book Brain: people, places, timeline (B)"
          title="Book Brain (B)"
          className="relative inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm text-text-2 transition hover:bg-surface-2 hover:text-text"
        >
          <Brain size={16} /> <span className="hidden md:inline">Brain</span>
        </Link>
        <BarButton label="Lenses for this chapter" shortcut="O" active={panel === "lens"} onClick={() => openPanel("lens")}>
          <Layers3 size={16} />
        </BarButton>
        <span className="hidden sm:contents">
          <BarButton label="Snap the paper page you're on" shortcut="P" onClick={() => snapInput.current?.click()} disabled={snapping}>
            <Camera size={16} className={snapping ? "breathe" : ""} />
          </BarButton>
        </span>
        <BarButton label="More" active={panel === "menu"} onClick={() => openPanel("menu")}>
          <Ellipsis size={17} />
        </BarButton>
      </nav>
      <input
        ref={snapInput}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void snap(f);
        }}
      />

      {/* Summoned surfaces */}
      <BrainPanels
        open={panel === "brain"}
        onClose={() => setPanel(null)}
        layers={brainLayers}
        setLayers={setBrainLayers}
        chapter={page?.chapter ?? chapter}
        position={position}
        pageText={pageText}
        handle={brain}
      />
      <LensTray
        open={panel === "lens"}
        onClose={() => setPanel(null)}
        bookId={id}
        position={position}
        chapter={page?.chapter ?? chapter}
        page={page?.page ?? pageNo}
        language={listenLang}
        onJump={goTo}
        onJumpTo={(p) => {
          const loc = locate(book, p);
          goTo(loc.chapter, loc.page);
        }}
        onBuiltin={(f) => {
          if (f === "full_cast") void listen();
          else if (f === "talk_to_character") openPanel("talk");
          else if (f === "sealed_envelopes" || f === "predict_twist") openPanel("envelopes");
          else if (f === "who_is_this") showLayer("people");
          else return false;
          return true;
        }}
      />
      <CommandBar
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        commands={commands}
        placeholder="Ask or jump to…"
        footer={
          <div className="flex items-start gap-3">
            <VoiceCommandButton bookId={id} position={position} chapter={page?.chapter} page={page?.page} onCommand={onVoiceCommand} />
            <div className="min-w-0 flex-1">
              <RewindBox
                bookId={id}
                position={position}
                onJump={(_p, c, pg) => {
                  setCmdOpen(false);
                  goTo(c, pg);
                }}
              />
            </div>
          </div>
        }
        freeText={{
          label: (q) => `Ask the book: “${q}”`,
          icon: <MessageCircleQuestion size={15} />,
          run: (q) => {
            setAskSeed({ q, n: Date.now() });
            setPanel("ask");
          },
        }}
      />
      <AskSheet
        open={panel === "ask"}
        onClose={() => setPanel(null)}
        bookId={id}
        position={position}
        language={listenLang}
        onGoTo={goTo}
        onPinned={() => void refreshPins(position, false)}
        seed={askSeed}
      />
      <TalkSheet
        open={panel === "talk"}
        onClose={() => setPanel(null)}
        bookId={id}
        chapter={page?.chapter ?? chapter}
        position={position}
        language={listenLang}
        handle={brain}
        voice={voice}
        initialWho={talkWho}
        speaking={speaking}
      />
      <EnvelopeSheet
        open={panel === "envelopes"}
        onClose={() => {
          setPanel(null);
          setComposing(false);
        }}
        envelopes={envelopes}
        status={envStatus}
        error={envError}
        draftQuestion={draftQuestion}
        composing={composing}
        setComposing={(v) => {
          if (v) setDraftQuestion("");
          setComposing(v);
        }}
        onSeal={seal}
      />
      <HmmSheet open={panel === "hmm"} onClose={() => setPanel(null)} pins={pins} soon={pinsSoon} onPin={addPin} />
      <BookMenu
        open={panel === "menu"}
        onClose={() => setPanel(null)}
        bookId={id}
        chapter={page?.chapter ?? chapter}
        languages={languages}
        defaultLanguage={book.language}
        onTalk={() => openPanel("talk")}
        onEnvelopes={() => openPanel("envelopes")}
        onPreviously={() => {
          setPanel(null);
          setPreviously(true);
        }}
        onSnap={() => snapInput.current?.click()}
      />
      <Previously
        open={previously}
        onClose={() => setPreviously(false)}
        bookId={id}
        title={book.title}
        position={position}
        language={listenLang}
        voice={voice}
        speaking={speaking}
      />
      <EnvelopeReveal envelope={reveal} onClose={() => setReveal(null)} />
      <div className={cx("fixed top-14 right-16 z-30 hidden w-[min(300px,calc(100vw-24px))] origin-top-right scale-90 transition-opacity duration-1000 xl:block", cliffGone && "pointer-events-none opacity-0")}>
        <CliffResume bookId={id} currentPosition={position} onJump={(c, pg) => goTo(c, pg)} />
      </div>
      <Sheet open={narrate} onClose={() => setNarrate(false)} title="Listen along" kicker="Sentence by sentence">
        {narrate && page && (
          <SyncedNarration
            bookId={id}
            chapter={page.chapter}
            page={page.page}
            language={listenLang}
            autoPlay
            onJump={(p) => {
              const loc = locate(book, p);
              goTo(loc.chapter, loc.page);
            }}
            onEnded={() => go(1)}
          />
        )}
      </Sheet>
    </main>
  );
}

function sameName(a: string, b: string) {
  const n = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, "").trim();
  return n(a) === n(b) || n(a).endsWith(n(b)) || n(b).endsWith(n(a));
}
