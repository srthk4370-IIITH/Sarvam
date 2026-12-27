import { lazy } from "react";
/** General reading features (PRD 7.1, 7.2, 7.9). */
import { AudioLines, BookPlus, BookAudio, Fingerprint, SlidersHorizontal, Camera, Download, DoorOpen, FileCheck, FoldVertical, Gauge, HeartPulse, History, Languages, Link2, Mic2, NotebookPen, Rewind, Shuffle, Speech, Users, WholeWord } from "lucide-react";
import type { FeatureDef } from "../types";
import AddBook from "./AddBook";
const BookJournal = lazy(() => import("./BookJournal"));
const CharacterCards = lazy(() => import("./CharacterCards"));
const CodeSwitchDial = lazy(() => import("./CodeSwitchDial"));
const ExportBook = lazy(() => import("./ExportBook"));
const FoldToggle = lazy(() => import("./FoldToggle"));
const HeartbeatLine = lazy(() => import("./HeartbeatLine"));
import LanguageMix from "./LanguageMix";
const LibraryLinks = lazy(() => import("./LibraryLinks"));
const NarratorAudition = lazy(() => import("./NarratorAudition"));
const PageReport = lazy(() => import("./PageReport"));
const ReadAloudYourself = lazy(() => import("./ReadAloudYourself"));
const RegisterDial = lazy(() => import("./RegisterDial"));
import Recap from "./Previously";
const RewindBox = lazy(() => import("./RewindBox"));
import SnapMyPage from "./SnapMyPage";
const SpoilerUnlock = lazy(() => import("./SpoilerUnlock"));
const SyncedNarration = lazy(() => import("./SyncedNarration"));
const Translation = lazy(() => import("./Translation"));
const VoiceAsk = lazy(() => import("./VoiceAsk"));
import YourSitting from "./YourSitting";
const YourVoice = lazy(() => import("./YourVoice"));

export { AddBookSheet } from "./AddBook";
export { CaptureCheckCard } from "./CaptureCheck";
export { CliffMoment } from "./CliffMoment";
export { DigitiseFlow } from "./Digitise";
export { EchoMoment } from "./EchoMoment";
export { FoldablePassage, useFold } from "./fold";
export { GuessFirstFork } from "./GuessFirstFork";
export { LanguageMix } from "./LanguageMix";
export { MetaConfirm } from "./MetaConfirm";
export { OpeningMoment, WhyThisBook } from "./OpeningMoment";
export { PreviouslyMoment } from "./Previously";
export { ShelfUpload } from "./ShelfUpload";
export { SnapMyPage } from "./SnapMyPage";
export { TranslatedText, useTranslation } from "./translate";
export { WakingBrain } from "./WakingBrain";
export { WrapUpMoment } from "./WrapUpMoment";
export { BiteMeter } from "./YourSitting";

const any = ["any"] as const;
const def = (id: string, prd: string, title: string, blurb: string, surface: FeatureDef["surface"], icon: FeatureDef["icon"], component: FeatureDef["component"], keywords: string[], genres: FeatureDef["genres"] = [...any]): FeatureDef => ({ id, prd, title, blurb, surface, icon, component, keywords, genres });

export const features: FeatureDef[] = [
  def("read_aloud_yourself", "RA1", "Read it aloud yourself", "Read the page in your voice and see which words landed", "desk", BookAudio, ReadAloudYourself, ["read aloud", "pronunciation", "fluency", "practice"]),
  def("register_dial", "TR1", "Tone dial", "This page in your language, formal to mixed, in either script", "desk", SlidersHorizontal, RegisterDial, ["translate", "roman", "hinglish", "tone", "formal"]),
  def("your_voice", "VC1", "Your voice", "Have pages read to you in your own voice", "settings", Fingerprint, YourVoice, ["clone", "narrator", "my voice"]),
  def("translation", "2.7", "Read it in my language", "This page translated, side by side or tap to flip", "command", Languages, Translation, ["translate", "parallel", "hindi", "tamil"]),
  def("code_switch", "2.8", "Code-switch dial", "Ease into a weaker language, a little at a time", "command", Shuffle, CodeSwitchDial, ["mix", "hinglish", "learn language"]),
  def("narrator_audition", "2.2", "Narrator audition", "Pick who reads to you", "settings", Mic2, NarratorAudition, ["voice", "narrator"], ["life_history", "self_help", "ideas"]),
  def("synced_narration", "2.4/2.5", "Listen and follow", "Sentence lit as it is spoken; speed and 10 s back", "command", AudioLines, SyncedNarration, ["listen", "read aloud", "speed", "pace", "rewind 10"]),
  def("voice_ask", "2.13", "Ask in another language", "Read in one, discuss in another", "command", Speech, VoiceAsk, ["ask", "voice", "speak"]),
  def("book_journal", "2.19", "Book journal", "Say a thought; it keeps it in your words", "desk", NotebookPen, BookJournal, ["note", "journal", "summary"]),
  def("rewind_moment", "2.14", "Rewind to a moment", "Go back to when it happened, then return", "command", Rewind, RewindBox, ["go back", "find"]),
  def("spoiler_unlock", "2.15", "Spoil one thing", "One answer from ahead, only if you insist", "command", DoorOpen, SpoilerUnlock, ["spoiler", "tell me anyway"]),
  def("character_cards", "2.16", "People you've met", "Sign their cards and give them your names", "desk", Users, CharacterCards, ["who", "characters", "nickname"]),
  def("fold_filter", "2.18", "Fold and filter", "Tuck away what you want to skim; nothing is lost", "settings", FoldVertical, FoldToggle, ["skip", "descriptions", "just the ideas"]),
  def("library_links", "2.24", "Library brain", "Threads between your books", "desk", Link2, LibraryLinks, ["connections", "other books"]),
  def("recap", "1.14/2.20", "Previously in this book", "Tell it first, or hear a recap", "command", History, Recap, ["recap", "remind me", "what happened", "pick up"]),
  def("heartbeat", "2.23", "Heartbeat", "The tension of today's pages, and its peak", "desk", HeartPulse, HeartbeatLine, ["tension", "peak"]),
  def("your_sitting", "2.3/1.12", "Your sitting", "How far you are and where to stop next", "desk", Gauge, YourSitting, ["progress", "bite", "goal", "minutes"]),
  def("add_book", "1.9/1.5", "Add a book", "Upload a file or scan pages", "you", BookPlus, AddBook, ["upload", "scan", "digitise", "import"]),
  def("snap_page", "1.3/1.4", "Snap my page", "Photograph your paper page to move your place", "command", Camera, SnapMyPage, ["photo", "camera", "where am i"]),
  def("page_report", "1.10", "Page check report", "Which scanned pages came through", "you", FileCheck, PageReport, ["unreadable", "retake"]),
  def("export_book", "1.13", "Export this book", "EPUB or PDF, in any language", "you", Download, ExportBook, ["download", "pdf", "epub"]),
  def("language_mix", "1.6", "Languages on this page", "What is mixed into the text", "command", WholeWord, LanguageMix, ["mixed", "language"]),
];
