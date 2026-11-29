import { ExerciseType } from '../../generated/prisma/enums';
import {
  GREEN_MIN,
  ProficiencyBand,
  RED_MAX,
} from '../vocabulary-items/proficiency';

/**
 * How a word's proficiency (0 to 1) moves after an answer:
 *
 *   new = old + LEARNING_RATE x weight x (outcome - old)
 *
 * so each answer moves the word a fraction of the way towards how well it was answered. Harder
 * question types carry more weight, because they show more about whether the word is known.
 */
export const LEARNING_RATE = 0.3;

// How much an answer to this kind of question counts.
export function exerciseWeight(type: ExerciseType): number {
  switch (type) {
    case 'TRANSLATION': // typed answer
    case 'FILL_IN_BLANK': // typed answer
      return 1.0;
    case 'MULTIPLE_CHOICE': // a guess can be right
      return 0.6;
    case 'MATCHING':
      return 0.5;
    case 'FLASHCARD': // the learner marks themselves
      return 0.4;
    default:
      // Sentence construction and open-ended writing are marked by AI, in a later phase.
      throw new Error(`No proficiency weight is defined for ${type} yet`);
  }
}

export type FlashcardRating = 'KNEW_IT' | 'ALMOST' | "DIDN'T_KNOW";

// A flashcard has no right answer to compare against, so the learner's own rating is the outcome.
export function flashcardOutcome(rating: FlashcardRating): 0 | 0.5 | 1 {
  switch (rating) {
    case 'KNEW_IT':
      return 1;
    case 'ALMOST':
      return 0.5;
    case "DIDN'T_KNOW":
      return 0;
  }
}

export function updateProficiency(
  current: number,
  weight: number,
  outcome: number,
): number {
  const next = current + LEARNING_RATE * weight * (outcome - current);
  return Math.min(1, Math.max(0, next));
}

export function proficiencyBand(proficiency: number): ProficiencyBand {
  if (proficiency < RED_MAX) return 'RED';
  if (proficiency < GREEN_MIN) return 'YELLOW';
  return 'GREEN';
}

const BAND_RANK: Record<ProficiencyBand, number> = {
  RED: 0,
  YELLOW: 1,
  GREEN: 2,
};

export interface ProficiencyChange {
  before: number;
  after: number;
  bandBefore: ProficiencyBand;
  bandAfter: ProficiencyBand;
  // Whether the word moved to a different color, and which way.
  moved: 'UP' | 'DOWN' | 'SAME';
}

// `outcome` is null when there is nothing to score (the question was skipped): the word is left
// exactly as it was.
export function applyAnswer(
  current: number,
  type: ExerciseType,
  outcome: number | null,
): ProficiencyChange {
  const after =
    outcome === null
      ? current
      : updateProficiency(current, exerciseWeight(type), outcome);
  const bandBefore = proficiencyBand(current);
  const bandAfter = proficiencyBand(after);
  const difference = BAND_RANK[bandAfter] - BAND_RANK[bandBefore];
  return {
    before: current,
    after,
    bandBefore,
    bandAfter,
    moved: difference > 0 ? 'UP' : difference < 0 ? 'DOWN' : 'SAME',
  };
}

/**
 * What to add to a word's right/wrong counters. A near miss counts as neither: it was not right,
 * but not wrong enough to count against the word. A skipped question counts as neither too.
 */
export function counterChange(outcome: number | null): {
  correct: number;
  incorrect: number;
} {
  if (outcome === null) return { correct: 0, incorrect: 0 };
  return {
    correct: outcome >= 1 ? 1 : 0,
    incorrect: outcome <= 0 ? 1 : 0,
  };
}
