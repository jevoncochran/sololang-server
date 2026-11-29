import { BadRequestException } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import {
  PartOfSpeech,
  PracticeSessionRequestType,
} from '../../generated/prisma/enums';
import { proficiencyFilter } from '../vocabulary-items/proficiency';

const DAY_MS = 24 * 60 * 60 * 1000;

// "Not recently reviewed" and "recently added" look back this many days.
export const NOT_RECENTLY_REVIEWED_DAYS = 7;
export const RECENTLY_ADDED_DAYS = 7;

export interface SessionRequest {
  requestType: PracticeSessionRequestType;
  categoryId?: string;
  partOfSpeech?: PartOfSpeech;
  // For CUSTOM_SELECTION: the words the learner picked.
  vocabularyItemIds?: string[];
}

/**
 * The database filter for which of the learner's words a session may use. Everything is
 * limited to one language enrollment.
 */
export function buildWordFilter(
  languageEnrollmentId: string,
  request: SessionRequest,
  now: Date = new Date(),
): Prisma.VocabularyItemWhereInput {
  const base: Prisma.VocabularyItemWhereInput = { languageEnrollmentId };
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS);

  switch (request.requestType) {
    case 'ALL':
      return base;
    case 'RED':
    case 'YELLOW':
    case 'GREEN':
      return {
        ...base,
        proficiency: proficiencyFilter(request.requestType),
      };
    case 'GREEN_AND_YELLOW':
      return { ...base, proficiency: { gte: proficiencyFilter('YELLOW').gte } };
    case 'YELLOW_AND_RED':
      return { ...base, proficiency: { lt: proficiencyFilter('YELLOW').lt } };
    case 'CATEGORY':
      if (!request.categoryId) {
        throw new BadRequestException(
          'Choose a category to practice by category.',
        );
      }
      return {
        ...base,
        categories: { some: { categoryId: request.categoryId } },
      };
    case 'PART_OF_SPEECH':
      if (!request.partOfSpeech) {
        throw new BadRequestException(
          'Choose a part of speech to practice by part of speech.',
        );
      }
      return { ...base, partOfSpeech: request.partOfSpeech };
    case 'NOT_RECENTLY_REVIEWED':
      return {
        ...base,
        OR: [
          { lastPracticedAt: null },
          { lastPracticedAt: { lt: daysAgo(NOT_RECENTLY_REVIEWED_DAYS) } },
        ],
      };
    case 'RECENTLY_ADDED':
      return { ...base, createdAt: { gte: daysAgo(RECENTLY_ADDED_DAYS) } };
    case 'CUSTOM_SELECTION':
      if (!request.vocabularyItemIds?.length) {
        throw new BadRequestException('Pick at least one word to practice.');
      }
      return { ...base, id: { in: request.vocabularyItemIds } };
  }
}

export interface WordCandidate {
  id: string;
  proficiency: number;
  lastPracticedAt: Date | null;
}

/**
 * Which words come up is decided by review dates, not by color. Each word has a review interval
 * that grows with its proficiency, and the words furthest past their interval come first:
 *
 *   interval = 2 ^ (5 x proficiency) days      (1 day at 0, 4 at 0.4, 13 at 0.75, 32 at 1)
 *   priority = days since last practiced / interval      (1 = due today, 3 = three times overdue)
 *
 * Time away never changes a word's proficiency: it only makes the word more overdue, so the weak
 * words surface first when the learner comes back. A big bank of learned words can't crowd out
 * weak ones either, because a learned word only competes once it is due.
 *
 * This ranks whatever words it is given, so it works the same on a filtered pool (one category,
 * one color, a hand-picked set).
 */
const INTERVAL_GROWTH_PER_PROFICIENCY = 5;

export function reviewIntervalDays(proficiency: number): number {
  const clamped = Math.min(1, Math.max(0, proficiency));
  return Math.pow(2, INTERVAL_GROWTH_PER_PROFICIENCY * clamped);
}

// A word never practiced is as urgent as one three times past its interval: ahead of anything
// merely due, but not ahead of everything, so a fresh import of 100 words can't bury the rest.
export const NEW_WORD_PRIORITY = 3;
// However long a word has been left, it counts as no more overdue than this.
export const MAX_PRIORITY = 30;
// Words with nearly the same priority come out in a different order each time.
const JITTER = 0.15;

export function reviewPriority(word: WordCandidate, now: Date): number {
  if (word.lastPracticedAt === null) return NEW_WORD_PRIORITY;
  const daysSince = Math.max(
    0,
    (now.getTime() - word.lastPracticedAt.getTime()) / DAY_MS,
  );
  return Math.min(
    MAX_PRIORITY,
    daysSince / reviewIntervalDays(word.proficiency),
  );
}

/**
 * Picks up to `count` different words: the most overdue first. If fewer words are overdue than
 * the session needs, it fills up with the ones closest to being due, so a session is always full
 * when the pool has enough words. `random` is injectable so tests are repeatable.
 */
export function selectWords(
  candidates: WordCandidate[],
  count: number,
  now: Date = new Date(),
  random: () => number = Math.random,
): string[] {
  return candidates
    .map((word) => ({
      id: word.id,
      score: reviewPriority(word, now) * (1 + JITTER * (2 * random() - 1)),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, count))
    .map((entry) => entry.id);
}
