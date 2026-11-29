import { MistakeType } from '../../generated/prisma/enums';
import type { AnswerVerdict } from './answer-marking';
import type { ProficiencyBand } from '../vocabulary-items/proficiency';

// Pure helpers for building and summing up a practice session.

export const SESSION_SIZES = [5, 10, 20] as const;
export const DEFAULT_SESSION_SIZE = 10;

export function shuffled<T>(
  items: T[],
  random: () => number = Math.random,
): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// A missed word comes back after this many other questions.
export const RETRY_GAP = 3;

/**
 * Where to put the retry of a missed word: after this many of the questions still to come, or
 * null for not at all. With nothing left to come between them, the retry would be the very next
 * question, and a word is never asked twice in a row.
 */
export function retryGap(remainingQuestions: number): number | null {
  return remainingQuestions < 1
    ? null
    : Math.min(RETRY_GAP, remainingQuestions);
}

// A word is retried at most once per session, so a session can't go on forever.
export const MAX_QUESTIONS_PER_WORD = 2;

// What kind of mistake an answer was, for the attempt record.
export function mistakeTypeFor(verdict: AnswerVerdict): MistakeType | null {
  switch (verdict) {
    case 'INCORRECT':
      return 'VOCABULARY_RECALL';
    case 'NEAR_MISS':
      return 'SPELLING';
    case 'WRONG_SCRIPT':
      return 'OTHER';
    case 'CORRECT':
    case 'SKIPPED':
      return null;
  }
}

export interface AttemptRecord {
  vocabularyItemId: string;
  targetTerm: string;
  nativeTerm: string;
  verdict: AnswerVerdict;
  proficiencyBefore: number;
  proficiencyAfter: number;
  bandBefore: ProficiencyBand;
  bandAfter: ProficiencyBand;
}

export interface WordChange {
  vocabularyItemId: string;
  targetTerm: string;
  nativeTerm: string;
  proficiencyBefore: number;
  proficiencyAfter: number;
  bandBefore: ProficiencyBand;
  bandAfter: ProficiencyBand;
  moved: 'UP' | 'DOWN' | 'SAME';
}

export interface SessionSummary {
  totalQuestions: number;
  answered: number;
  correct: number;
  nearMisses: number;
  incorrect: number;
  skipped: number;
  // Each word that was practiced, from where it started to where it ended up.
  words: WordChange[];
}

const BAND_RANK: Record<ProficiencyBand, number> = {
  RED: 0,
  YELLOW: 1,
  GREEN: 2,
};

/**
 * Sums up a session. `attempts` must be in the order they were answered. A word asked twice
 * (a missed word comes back) is reported once, from its first starting point to its last.
 */
export function summarize(
  attempts: AttemptRecord[],
  totalQuestions: number,
): SessionSummary {
  const count = (verdict: AnswerVerdict) =>
    attempts.filter((a) => a.verdict === verdict).length;

  const byWord = new Map<string, WordChange>();
  for (const attempt of attempts) {
    const existing = byWord.get(attempt.vocabularyItemId);
    byWord.set(attempt.vocabularyItemId, {
      vocabularyItemId: attempt.vocabularyItemId,
      targetTerm: attempt.targetTerm,
      nativeTerm: attempt.nativeTerm,
      proficiencyBefore:
        existing?.proficiencyBefore ?? attempt.proficiencyBefore,
      bandBefore: existing?.bandBefore ?? attempt.bandBefore,
      proficiencyAfter: attempt.proficiencyAfter,
      bandAfter: attempt.bandAfter,
      moved: 'SAME',
    });
  }
  const words = [...byWord.values()].map((word) => {
    const difference = BAND_RANK[word.bandAfter] - BAND_RANK[word.bandBefore];
    return {
      ...word,
      moved: difference > 0 ? 'UP' : difference < 0 ? 'DOWN' : 'SAME',
    } as WordChange;
  });

  return {
    totalQuestions,
    answered: attempts.length,
    correct: count('CORRECT'),
    nearMisses: count('NEAR_MISS'),
    incorrect: count('INCORRECT') + count('WRONG_SCRIPT'),
    skipped: count('SKIPPED'),
    words,
  };
}
