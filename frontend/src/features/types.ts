import type { ComponentType } from "react";
import type { BookContents } from "@/lib/api";

/**
 * The feature contract. Every ported PRD feature is one FeatureDef with one component.
 * The host (desk drawer, Brain section, select-a-line bar, command line, You page) decides where it
 * shows and gives it the frame (title, close, scroll); the component renders content only.
 */

/** Where a feature lives (PRD 7.13 placement, "split by use"). */
export type Surface =
  | "desk" // a tool used while reading: opens from the right-edge desk drawer
  | "brain" // a reflective view: a section on the Brain page
  | "line" // acts on a selected line: appears in the select-a-line bar
  | "moment" // arrives on its own at a break (the reader page mounts it)
  | "command" // an action with no screen of its own, or a sheet opened from the command line
  | "you" // the You / Today / Library side, across books
  | "settings"; // a control in the settings sheet

export type Genre = "fiction" | "life_history" | "self_help" | "academic" | "ideas" | "poetry_plays" | "children" | "any";

/** Props every feature component receives. `position` is the spoiler wall: never read past it. */
export type FeatureProps = {
  bookId: string;
  book: BookContents | null;
  /** reader's furthest sentence (the spoiler wall) */
  position: number;
  chapter: number;
  page: number;
  /** reading/listening language, e.g. "en-IN", "hi-IN" */
  language: string;
  /** jump the reader to a sentence position */
  onJump: (position: number) => void;
  /** close the frame the feature is shown in */
  onClose: () => void;
  /** only for surface "line": the selected text and where it starts */
  selection?: { text: string; position: number };
};

export type FeatureDef = {
  /** stable id; matches the backend traits registry id where one exists (e.g. "clue_board") */
  id: string;
  /** PRD id, e.g. "M1", "B4", "2.9" */
  prd: string;
  title: string;
  /** one line, the reader's benefit, shown in the command line and desk */
  blurb: string;
  surface: Surface;
  genres: Genre[];
  /** extra words the command line / voice agent can match on */
  keywords?: string[];
  /** lucide icon component */
  icon: ComponentType<{ size?: number; className?: string }>;
  component: ComponentType<FeatureProps>;
  /** what the reader is doing with it; groups the tool list */
  group?: "understand" | "play" | "remember" | "share";
  kidsOnly?: boolean;
  /** engine moment that brings this tool to the reader */
  moment?: string;
};
