import { lazy } from "react";
import { Ear, FlaskConical, Globe, Layers, ListChecks, Mail, MapPin, MessagesSquare, Microscope, Milestone, Hourglass, ScrollText, Signpost } from "lucide-react";
import type { FeatureDef } from "../types";
import DecisionPoints from "./DecisionPoints";
const EraCard = lazy(() => import("./EraCard"));
const HeardIt = lazy(() => import("./HeardIt"));
import Interview from "./Interview";
import Letters from "./Letters";
const LifeTimeline = lazy(() => import("./LifeTimeline"));
const ResearchBehind = lazy(() => import("./ResearchBehind"));
const Rulebook = lazy(() => import("./Rulebook"));
import Takeaways from "./Takeaways";
const Tellers = lazy(() => import("./Tellers"));
import TryIt from "./TryIt";
const TheirWorld = lazy(() => import("./TheirWorld"));
const WhereItHappened = lazy(() => import("./WhereItHappened"));

export { DecisionMoment } from "./DecisionPoints";

export { TryIt };

export const features: FeatureDef[] = [
  { id: "life_timeline", prd: "B1", title: "Life thread", blurb: "See their life and people so far, and what age they are now.", surface: "brain", genres: ["life_history"], keywords: ["timeline", "people", "who is", "age"], icon: Milestone, component: LifeTimeline },
  { id: "their_world", prd: "TW1", title: "Their world", blurb: "When this is, what was going on around them, and why it is written like this.", surface: "desk", genres: ["life_history"], keywords: ["when", "history", "why written", "time", "context", "author"], icon: Hourglass, component: TheirWorld },
  { id: "era_card", prd: "B2", title: "The world then", blurb: "Feel the time they lived in, next to their state of mind.", surface: "brain", genres: ["life_history"], keywords: ["era", "history", "what was happening", "context"], icon: Globe, component: EraCard },
  { id: "decision_points", prd: "B4", title: "What would you do", blurb: "Choose before you know what they did.", surface: "desk", genres: ["life_history"], keywords: ["decision", "choice", "ledger"], icon: Signpost, component: DecisionPoints },
  { id: "interview_at_age", prd: "B5", title: "Interview them", blurb: "Talk to them as they are on your page.", surface: "desk", genres: ["life_history"], keywords: ["ask them", "talk", "voice"], icon: MessagesSquare, component: Interview },
  { id: "letters_across_time", prd: "B6", title: "Letters across time", blurb: "Write to them now; the reply waits on the last page.", surface: "desk", genres: ["life_history"], keywords: ["letter", "write to"], icon: Mail, component: Letters },
  { id: "where_it_happened", prd: "B7", title: "Where it happened", blurb: "Put the places you read about on a map.", surface: "brain", genres: ["life_history"], keywords: ["map", "places", "where"], icon: MapPin, component: WhereItHappened },
  { id: "takeaways", prd: "S1", title: "Takeaways", blurb: "Keep the ideas, tick them off, try your own numbers.", surface: "desk", genres: ["self_help"], keywords: ["checklist", "summary", "reflection", "worked example"], icon: ListChecks, component: Takeaways },
  { id: "research_behind", prd: "S2", title: "Research behind it", blurb: "See how well a claim holds up.", surface: "line", genres: ["self_help"], keywords: ["evidence", "is this true", "claim", "science"], icon: Microscope, component: ResearchBehind },
  { id: "try_it", prd: "S3", title: "Try it today", blurb: "Turn a chapter into a one-day experiment and a when-then plan.", surface: "desk", genres: ["self_help"], keywords: ["experiment", "habit", "plan", "nudge"], icon: FlaskConical, component: TryIt },
  { id: "my_rulebook", prd: "S4", title: "My rulebook", blurb: "Keep, tweak or drop each rule and make your own edition.", surface: "desk", genres: ["self_help"], keywords: ["rules", "my edition"], icon: ScrollText, component: Rulebook },
  { id: "tellers", prd: "EP1", title: "Who is telling this", blurb: "Never lose the thread of a story inside a story.", surface: "desk", genres: ["any"], keywords: ["narrator", "frame", "epic", "myth"], icon: Layers, component: Tellers },
  { id: "heard_it", prd: "EP2", title: "The way I heard it", blurb: "Tell it your way first, then see how this book tells it.", surface: "desk", genres: ["any"], keywords: ["epic", "myth", "story", "grandmother", "version"], icon: Ear, component: HeardIt },
];
