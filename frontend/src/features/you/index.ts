import { lazy } from "react";
import { createElement } from "react";
import { Bell, Flame, Gift, HelpCircle, Image, Lightbulb, Mic, MicVocal, Moon, Settings, Sparkles, Sunrise, TrainFront } from "lucide-react";
import type { FeatureDef, FeatureProps } from "../types";
import "./a11y";
const AnalogyCard = lazy(() => import("./AnalogyCard"));
const CommutePack = lazy(() => import("./CommutePack"));
import Constellation from "./Constellation";
import { EndOfBookMoment } from "./EndOfBook";
const GuessDuel = lazy(() => import("./GuessDuel"));
import { NudgeToggle } from "./NudgeToggle";
import { Onboarding } from "./Onboarding";
import Recommend from "./Recommend";
import OfflineTonightChip from "./OfflineTonightChip";
import { SettingsSheet } from "./SettingsSheet";
import { StreakPanel } from "./StreakChip";
const TakeCard = lazy(() => import("./TakeCard"));
import { TodayPanel } from "./TodayCard";
const VoiceNotes = lazy(() => import("./VoiceNotes"));

export { Onboarding, SettingsSheet, EndOfBookMoment };
export { StreakChip } from "./StreakChip";
export { OfflineTonightChip, Recommend as GiftSealedLine };
export { TodayEpisode, TodayQueue } from "./TodayCard";

const any: FeatureDef["genres"] = ["any"];
const OnboardingFeature = ({ onClose }: FeatureProps) => createElement(Onboarding, { onDone: onClose });
const SettingsFeature = ({ bookId, onClose }: FeatureProps) => createElement(SettingsSheet, { bookId: bookId || undefined, onClose });

export const features: FeatureDef[] = [
  { id: "onboarding", prd: "PE1", title: "Set up by voice", blurb: "Say how you like to read", surface: "you", genres: any, keywords: ["language", "goal", "start over"], icon: Mic, component: OnboardingFeature },
  { id: "today", prd: "G1", title: "Today", blurb: "Your episode and what's due to remember", surface: "you", genres: any, keywords: ["episode", "recall", "review", "queue"], icon: Sunrise, component: TodayPanel },
  { id: "streak", prd: "G3", title: "Reading streak", blurb: "Days you read, with skip days", surface: "you", genres: any, keywords: ["habit", "freeze"], icon: Flame, component: StreakPanel },
  { id: "nudge", prd: "G4", title: "Daily nudge", blurb: "One spoiler-free question a day", surface: "settings", genres: any, keywords: ["notification", "reminder"], icon: Bell, component: NudgeToggle },
  { id: "constellation", prd: "G6", title: "Constellation", blurb: "The people and ideas across your books", surface: "you", genres: any, keywords: ["sky", "library", "links"], icon: Sparkles, component: Constellation },
  { id: "commute_pack", prd: "G8", title: "Offline tonight", blurb: "Take the next stretch offline", surface: "you", genres: any, keywords: ["offline", "download", "metro", "commute"], icon: TrainFront, component: CommutePack },
  { id: "end_of_book", prd: "G10", title: "The last page", blurb: "What you carried, returned to you", surface: "moment", genres: any, keywords: ["ending", "finished"], icon: Moon, component: EndOfBookMoment },
  { id: "analogy", prd: "PE5", title: "In my world", blurb: "This idea, in terms of your own life", surface: "line", genres: any, keywords: ["analogy", "example", "explain"], icon: Lightbulb, component: AnalogyCard },
  { id: "take_card", prd: "SH1", title: "Take card", blurb: "Share a line with your take on it", surface: "line", genres: any, keywords: ["share", "quote", "card"], icon: Image, component: TakeCard },
  { id: "guess_duel", prd: "SH2", title: "Guess duel", blurb: "Make predictions against a friend", surface: "desk", genres: any, keywords: ["friend", "predict", "bet"], icon: HelpCircle, component: GuessDuel },
  { id: "voice_notes", prd: "SH3", title: "Voice notes that wait", blurb: "Spoken notes that open at their page", surface: "desk", genres: any, keywords: ["note", "friend", "circle", "margin voices"], icon: MicVocal, component: VoiceNotes },
  { id: "recommend", prd: "SH4", title: "Gift a sealed line", blurb: "Give a book with a line that opens when they reach it", surface: "you", genres: any, keywords: ["recommend", "gift", "pass it on"], icon: Gift, component: Recommend },
  { id: "settings", prd: "PE3", title: "Settings", blurb: "Languages, help, accessibility, your data", surface: "settings", genres: any, keywords: ["language", "accessibility", "large text", "erase", "age", "help dial"], icon: Settings, component: SettingsFeature },
];
export { useReadingTracker } from "./useReadingTracker";
