"use client";

/**
 * Adapters: each feature engineer's component takes slightly different props. These wrap them in
 * the common BlockProps shape so BlockHost can mount any of them by feature id. Imported lazily
 * by BlockHost (one chunk), so none of this loads until a lens is opened.
 */

import { useState } from "react";
import type { BlockProps } from "@/components/BlockHost";
import {
  BookClub,
  FarewellCards,
  KidsCorner,
  OldWordsStrip,
  RulesNotebook,
  SceneLight,
  SoundscapeToggle,
  Storyteller,
  WordBank,
  WordCard,
  WorldMap,
} from "@/components/blocks/fiction";
import {
  Anthology,
  ArgumentMap,
  ConfusionPins,
  DebateAuthor,
  ExamMode,
  Explainer,
  GuessNextStep,
  LineStudy,
  MindShift,
  PlayRoles,
  Recital,
  Steelman,
  StudyPack,
  TeachKid,
  ThinkersTable,
} from "@/components/blocks/study";
import { FoldToggle, SyncedNarration } from "@/components/blocks/reading";
import type { OldWord } from "@/lib/api-fiction";

/** Study blocks jump by position; the reader jumps by chapter/page. */
function study(p: BlockProps) {
  return { bookId: p.bookId, position: p.position, chapter: p.chapter, language: p.language, onJump: p.onJumpTo };
}

export const A = {
  // fiction (named exports)
  book_club: (p: BlockProps) => <BookClub bookId={p.bookId} chapter={p.chapter} position={p.position} language={p.language} />,
  soundscape: (p: BlockProps) => <SoundscapeToggle bookId={p.bookId} chapter={p.chapter} page={p.page} defaultOn />,
  scene_light: (p: BlockProps) => <SceneLight bookId={p.bookId} chapter={p.chapter} page={p.page} enabled />,
  world_map: (p: BlockProps) => <WorldMap bookId={p.bookId} position={p.position} />,
  world_rules: (p: BlockProps) => <RulesNotebook bookId={p.bookId} position={p.position} chapter={p.chapter} page={p.page} />,
  farewells: (p: BlockProps) => <FarewellCards bookId={p.bookId} position={p.position} asPanel />,
  word_bank: (p: BlockProps) => <WordBank bookId={p.bookId} />,
  kids_corner: (p: BlockProps) => <KidsCorner bookId={p.bookId} chapter={p.chapter} page={p.page} language={p.language} />,
  storyteller: (p: BlockProps) => <Storyteller bookId={p.bookId} position={p.position} language={p.language} />,
  old_words: function OldWords(p: BlockProps) {
    const [w, setW] = useState<OldWord | null>(null);
    return (
      <div className="space-y-3">
        <OldWordsStrip bookId={p.bookId} chapter={p.chapter} page={p.page} onWord={setW} />
        {w && <WordCard bookId={p.bookId} word={w.word} position={w.position} language={p.language} />}
      </div>
    );
  },
  // reading
  fold_descriptions: (p: BlockProps) => <FoldToggle bookId={p.bookId} />,
  read_along: (p: BlockProps) => (
    <SyncedNarration bookId={p.bookId} chapter={p.chapter} page={p.page} language={p.language} onJump={p.onJumpTo} />
  ),
  // study
  argument_map: (p: BlockProps) => <ArgumentMap {...study(p)} />,
  formula_sheet: (p: BlockProps) => <StudyPack {...study(p)} />,
  jargon_explainer: (p: BlockProps) => <Explainer {...study(p)} />,
  line_meanings: (p: BlockProps) => <LineStudy {...study(p)} linePosition={p.position} />,
  many_readings: (p: BlockProps) => <LineStudy {...study(p)} linePosition={p.position} initialTab="readings" />,
  mind_shift_meter: (p: BlockProps) => <MindShift {...study(p)} />,
  guess_next_step: (p: BlockProps) => <GuessNextStep {...study(p)} />,
  teach_kid: (p: BlockProps) => <TeachKid {...study(p)} />,
  confusion_pin: (p: BlockProps) => <ConfusionPins {...study(p)} />,
  exam_mode: (p: BlockProps) => <ExamMode {...study(p)} />,
  debate_author: (p: BlockProps) => <DebateAuthor {...study(p)} />,
  steelman: (p: BlockProps) => <Steelman {...study(p)} />,
  thinkers_table: (p: BlockProps) => <ThinkersTable {...study(p)} />,
  recital: (p: BlockProps) => <Recital {...study(p)} />,
  play_roles: (p: BlockProps) => <PlayRoles {...study(p)} page={p.page} />,
  anthology: (p: BlockProps) => <Anthology bookId={p.bookId} onJump={p.onJumpTo} />,
} satisfies Record<string, (p: BlockProps) => React.ReactNode>;

export type AdaptedId = keyof typeof A;
