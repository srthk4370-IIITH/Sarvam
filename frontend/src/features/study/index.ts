import { lazy } from "react";
import { BookHeart, BookOpenText, CalendarClock, CircleHelp, GraduationCap, Lightbulb, MessagesSquare, Mic2, Network, Scale, Shield, Smile, Sparkles, Sunrise, Theater, Users, Volume2, Waves } from "lucide-react";
import type { FeatureDef } from "../types";
const Anthology = lazy(() => import("./Anthology"));
const ArgumentMap = lazy(() => import("./ArgumentMap"));
const ConfusionPins = lazy(() => import("./ConfusionPins"));
const DebateAuthor = lazy(() => import("./DebateAuthor"));
const ExamMode = lazy(() => import("./ExamMode"));
const Explainer = lazy(() => import("./Explainer"));
import GuessNextStep from "./GuessNextStep";
import LineStudy, { ManyReadings } from "./LineStudy";
const MindShift = lazy(() => import("./MindShift"));
const MorningLine = lazy(() => import("./MorningLine"));
const OtherVoice = lazy(() => import("./OtherVoice"));
const PlayRoles = lazy(() => import("./PlayRoles"));
import Recital from "./Recital";
const ShakyMap = lazy(() => import("./ShakyMap"));
import Steelman from "./Steelman";
import StudyPack from "./StudyPack";
const TeachKid = lazy(() => import("./TeachKid"));
const ThinkersTable = lazy(() => import("./ThinkersTable"));

import SitWithLine from "./SitWithLine";
import ExamToggle from "./ExamToggle";
export { StudyPack, GuessNextStep, SitWithLine, ExamToggle };

const features: FeatureDef[] = [
  { id: "shaky_map", prd: "A6", title: "Shaky map", blurb: "See which ideas really stayed with you", surface: "brain", genres: ["academic"], keywords: ["concepts", "understand", "test myself"], icon: Waves, component: ShakyMap },
  { id: "argument_map", prd: "I1", title: "Argument map", blurb: "See how the case is built, claim by claim", surface: "brain", genres: ["ideas"], keywords: ["thesis", "objection", "counterpoint", "logic"], icon: Network, component: ArgumentMap },
  { id: "jargon_explainer", prd: "I1", title: "Make it click", blurb: "Terms, analogies, steps and comparisons for a hard passage", surface: "line", genres: ["ideas", "academic"], keywords: ["explain", "jargon", "analogy", "compare", "steps", "code"], icon: Lightbulb, component: Explainer },
  { id: "debate_author", prd: "I2", title: "Debate the author", blurb: "Argue back, and hear the author answer in their own words", surface: "desk", genres: ["ideas"], keywords: ["argue", "disagree"], icon: MessagesSquare, component: DebateAuthor },
  { id: "mind_shift_meter", prd: "I2", title: "Mind-shift meter", blurb: "Watch your own view move across the book", surface: "desk", genres: ["ideas"], keywords: ["agree", "opinion"], icon: Scale, component: MindShift },
  { id: "steelman", prd: "I3", title: "Steelman me", blurb: "Meet the strongest case against your view", surface: "desk", genres: ["ideas"], keywords: ["rebuttal", "challenge"], icon: Shield, component: Steelman },
  { id: "thinkers_table", prd: "I4", title: "Thinkers' table", blurb: "An author from another of your books answers this one", surface: "desk", genres: ["ideas"], keywords: ["other books", "dialogue"], icon: Users, component: ThinkersTable },
  { id: "other_voice", prd: "I5", title: "The other voice", blurb: "Hear who the author is answering", surface: "desk", genres: ["ideas"], keywords: ["opponent", "who is speaking"], icon: Volume2, component: OtherVoice },
  { id: "formula_sheet", prd: "A1", title: "Study pack", blurb: "Formulas, ideas, cards, practice and a quiz from this chapter", surface: "desk", genres: ["academic"], keywords: ["flashcards", "quiz", "formula", "practice"], icon: GraduationCap, component: StudyPack },
  { id: "guess_next_step", prd: "A2", title: "Guess the next step", blurb: "Predict before you read, and remember it better", surface: "desk", genres: ["academic"], keywords: ["predict"], icon: Sparkles, component: GuessNextStep },
  { id: "teach_kid", prd: "A3", title: "Teach the curious kid", blurb: "Explain it to Mini and find what you missed", surface: "desk", genres: ["academic"], keywords: ["mini", "explain"], icon: Smile, component: TeachKid },
  { id: "confusion_pin", prd: "A4", title: "?? Confusion pin", blurb: "Mark what lost you; the book may clear it up", surface: "line", genres: ["academic"], keywords: ["confused", "stuck", "doubt"], icon: CircleHelp, component: ConfusionPins },
  { id: "exam_mode", prd: "A5", title: "Exam mode", blurb: "Spacing planned back from your test date", surface: "desk", genres: ["academic"], keywords: ["test", "revision", "schedule"], icon: CalendarClock, component: ExamMode },
  { id: "sit_with_line", prd: "P2", title: "Sit with a line", blurb: "One line from your page, and time to stay on it", surface: "desk", genres: ["poetry_plays"], keywords: ["poem", "slow", "stay"], icon: BookHeart, component: SitWithLine },
  { id: "line_meanings", prd: "P1", title: "What this line holds", blurb: "Plain sense, tone and hard words of a line", surface: "line", genres: ["poetry_plays"], keywords: ["meaning", "poetry"], icon: BookOpenText, component: LineStudy },
  { id: "many_readings", prd: "P2", title: "Many readings", blurb: "Several ways to read a line; choose yours or write one", surface: "line", genres: ["poetry_plays"], keywords: ["interpretation"], icon: BookOpenText, component: ManyReadings },
  { id: "recital", prd: "P1", title: "Recital", blurb: "Hear the poem read slowly", surface: "desk", genres: ["poetry_plays"], keywords: ["listen", "read aloud"], icon: Mic2, component: Recital },
  { id: "play_roles", prd: "P1", title: "Voices by role", blurb: "A voice for every part, and one you can read yourself", surface: "desk", genres: ["poetry_plays"], keywords: ["play", "scene", "rehearse"], icon: Theater, component: PlayRoles },
  { id: "anthology", prd: "P3", title: "The line that hit you", blurb: "Keep a line; it comes back some morning", surface: "line", genres: ["poetry_plays", "any"], keywords: ["save", "quote", "anthology"], icon: BookHeart, component: Anthology },
  { id: "morning_line", prd: "P3", title: "Morning line", blurb: "A line you kept, back again today", surface: "you", genres: ["poetry_plays", "any"], keywords: ["today", "anthology"], icon: Sunrise, component: MorningLine },
];

export { features };
