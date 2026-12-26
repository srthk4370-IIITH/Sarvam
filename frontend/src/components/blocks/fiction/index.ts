/**
 * Fiction building blocks (PRD 7.3). Named exports for direct mounting; the default-export files
 * ThreadsBoard / RelationshipMap / LoreCodex / ClueBoard are BlockHost entries for registry ids
 * threads_board / relationship_map / lore_codex / clue_board.
 */
export { SceneLight } from "./SceneLight";
export { SoundscapeToggle } from "./Soundscape";
export { soundscape } from "./soundscape-engine";
export { CliffResume, saveCliff } from "./CliffBookmark";
export { SceneCast } from "./SceneCast";
export { NameChapter, YourContents } from "./ChapterNaming";
export { ThreadsBoard } from "./ThreadsBoard";
export { RelationshipWeb } from "./RelationshipWeb";
export { BookClub } from "./BookClub";
export { HotSeat } from "./HotSeat";
export { RevealReactions, FarewellCards } from "./CharacterMoments";
export { LoreCodex, WorldMap, RulesNotebook } from "./WorldBlocks";
export { ClueBoard, SuspectBoard } from "./MysteryBlocks";
export { WordCard, OldWordsStrip, useOldWords, EraLens, AuthorCard, WordBank } from "./ClassicsBlocks";
export { KidsCorner, Storyteller, ReadAlong, SoundTaps } from "./KidsBlocks";
export { playSfx } from "./kids-sfx";
export { Bare } from "./instrument";
