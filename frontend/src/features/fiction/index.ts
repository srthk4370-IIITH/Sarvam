import { lazy } from "react";
import { Armchair, Baby, BookA, BookKey, Bookmark, CloudSun, Feather, IndianRupee, Landmark, Layers, MapPin, MessagesSquare, Mic, PenLine, Pin, Scale, ScrollText, Sparkles, Users, Volume2, Wand2 } from "lucide-react";
import type { FeatureDef } from "../types";
const ClueBoard = lazy(() => import("./ClueBoard"));
const Suspects = lazy(() => import("./Suspects"));
const FairPlay = lazy(() => import("./FairPlay"));
const LoreCodex = lazy(() => import("./LoreCodex"));
const WorldRules = lazy(() => import("./WorldRules"));
const OldWords = lazy(() => import("./OldWords"));
const Background = lazy(() => import("./Background"));
const ThenAndNow = lazy(() => import("./ThenAndNow"));
const AuthorCard = lazy(() => import("./AuthorCard"));
const ThenVsCity = lazy(() => import("./ThenVsCity"));
import WordBank from "./WordBank";
import KeepWord from "./KeepWord";
const BookClub = lazy(() => import("./BookClub"));
const HotSeat = lazy(() => import("./HotSeat"));
const ChapterNaming = lazy(() => import("./ChapterNaming"));
import CliffBookmark from "./CliffBookmark";
const RevealReactions = lazy(() => import("./CharacterMoments"));
const Forecasts = lazy(() => import("./Forecasts"));
const KidsNarration = lazy(() => import("./KidsNarration"));
import Storyteller from "./Storyteller";
const ReadAlong = lazy(() => import("./ReadAlong"));
const SoundTaps = lazy(() => import("./SoundTaps"));

export { RevealMoment } from "./CharacterMoments";
export { saveCliff } from "./CliffBookmark";
export { WordBank as WordReview, Storyteller };

export const features: FeatureDef[] = [
  { id: "clue_board", prd: "M1", title: "Clue tracker", blurb: "Pin what feels off and see it laid along the book.", surface: "desk", genres: ["fiction"], keywords: ["mystery","clues","detective"], icon: Pin, component: ClueBoard },
  { id: "suspects", prd: "M2", title: "Suspect board", blurb: "Slide your suspicion, then replay how your hunch moved.", surface: "brain", genres: ["fiction"], keywords: ["mystery","whodunit","replay"], icon: Users, component: Suspects },
  { id: "fair_play", prd: "M4", title: "Fair-play check", blurb: "See which clues were there all along.", surface: "desk", genres: ["fiction"], keywords: ["mystery","clues","reveal"], icon: Scale, component: FairPlay },
  { id: "lore_codex", prd: "FS1", title: "Lore codex", blurb: "Words of this world unlock as the book explains them.", surface: "brain", genres: ["fiction"], keywords: ["fantasy","glossary","terms"], icon: BookKey, component: LoreCodex },
  { id: "world_rules", prd: "FS3", title: "World rules", blurb: "Write the rules you notice and catch the page that bends one.", surface: "desk", genres: ["fiction"], keywords: ["fantasy","magic","notebook"], icon: ScrollText, component: WorldRules },
  { id: "old_words", prd: "C1", title: "Old words", blurb: "What a word means in this very sentence.", surface: "line", genres: ["fiction"], keywords: ["classic","meaning","dictionary","define"], icon: BookA, component: OldWords },
  { id: "background", prd: "C2", title: "Historical background", blurb: "The customs a reader back then would have known.", surface: "line", genres: ["fiction"], keywords: ["classic","era","history","context"], icon: Landmark, component: Background },
  { id: "then_and_now", prd: "C3", title: "Then and now", blurb: "Old money and measures in today's terms.", surface: "line", genres: ["fiction"], keywords: ["classic","money","rupees","convert"], icon: IndianRupee, component: ThenAndNow },
  { id: "author_card", prd: "C4", title: "Author's world", blurb: "The time and place the author wrote from.", surface: "desk", genres: ["fiction"], keywords: ["classic","author","era"], icon: Feather, component: AuthorCard },
  { id: "then_vs_city", prd: "C5", title: "Then and your city", blurb: "This chapter's customs, found where you live.", surface: "desk", genres: ["fiction"], keywords: ["classic","city","customs"], icon: MapPin, component: ThenVsCity },
  { id: "keep_word", prd: "C6", title: "Keep this word", blurb: "Keep a word from this line; it comes back before you forget it.", surface: "line", genres: ["any"], keywords: ["word", "vocabulary", "keep"], icon: Layers, component: KeepWord },
  { id: "word_bank", prd: "C6", title: "Word bank", blurb: "The words you kept come back just before you forget them.", surface: "desk", genres: ["fiction"], keywords: ["classic","vocabulary","review","words"], icon: Layers, component: WordBank },
  { id: "book_club", prd: "F11", title: "Book club", blurb: "A fan, a critic and a theorist talk over what you just read.", surface: "desk", genres: ["fiction"], keywords: ["discuss","chat","voices"], icon: MessagesSquare, component: BookClub },
  { id: "hot_seat", prd: "T4", title: "Hot seat", blurb: "Ask two characters the same thing and hear them differ.", surface: "desk", genres: ["fiction"], keywords: ["character","talk","two"], icon: Armchair, component: HotSeat },
  { id: "chapter_naming", prd: "F8", title: "Your contents", blurb: "Name each chapter and build your own contents page.", surface: "desk", genres: ["fiction"], keywords: ["chapter","title","contents"], icon: PenLine, component: ChapterNaming },
  { id: "cliff_bookmark", prd: "F6", title: "Cliff bookmark", blurb: "Pick up one beat before you stopped listening.", surface: "command", genres: ["fiction"], keywords: ["resume","continue","listening"], icon: Bookmark, component: CliffBookmark },
  { id: "reveal_reactions", prd: "T5", title: "Reveal reactions", blurb: "Characters answer the guesses you sealed about them.", surface: "brain", genres: ["fiction"], keywords: ["prediction","envelope","character"], icon: Sparkles, component: RevealReactions },
  { id: "forecasts", prd: "RD2", title: "Relationship weather", blurb: "Forecast sun or storm between two people and seal it.", surface: "desk", genres: ["fiction"], keywords: ["romance","forecast","predict"], icon: CloudSun, component: Forecasts },
  { id: "kids_corner", prd: "K1", title: "Story corner", blurb: "Read to me, with picture words and fun questions.", surface: "desk", genres: ["children"], keywords: ["kids","narrate","read to me"], icon: Baby, component: KidsNarration },
  { id: "storyteller", prd: "K2", title: "Your turn, storyteller", blurb: "Say what happens next and keep it on your sound shelf.", surface: "desk", genres: ["children"], keywords: ["kids","predict","story"], icon: Wand2, component: Storyteller },
  { id: "read_along", prd: "K3", title: "Read along", blurb: "Read aloud and watch your words light up.", surface: "desk", genres: ["children"], keywords: ["kids","practice","aloud"], icon: Mic, component: ReadAlong },
  { id: "sound_taps", prd: "K4", title: "Sound taps", blurb: "Tap the cow to hear the cow.", surface: "desk", genres: ["children"], keywords: ["kids","sound effects"], icon: Volume2, component: SoundTaps },
];
