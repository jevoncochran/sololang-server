import { BadRequestException } from '@nestjs/common';
import { FlashcardRating, flashcardOutcome } from '../proficiency-update';
import type { MarkResult } from '../answer-marking';
import {
  defineQuestionType,
  requireObject,
  StoredQuestion,
} from './question-type';

/**
 * A flashcard: shown one side, the learner flips it and rates how well they knew it. It is the
 * only kind where the answer is sent to the screen up front, since the learner marks themselves.
 */
interface FlashcardData {
  front: string;
  back: string;
  transliteration: string | null;
  exampleSentence: string | null;
  exampleTranslation: string | null;
}

export const FLASHCARD_RATINGS: FlashcardRating[] = [
  'KNEW_IT',
  'ALMOST',
  "DIDN'T_KNOW",
];

function markForRating(rating: FlashcardRating): MarkResult {
  const outcome = flashcardOutcome(rating);
  return {
    verdict:
      outcome === 1 ? 'CORRECT' : outcome === 0.5 ? 'NEAR_MISS' : 'INCORRECT',
    outcome,
    matchedAnswer: null,
    nearMissReason: null,
  };
}

export const flashcardQuestionType = defineQuestionType<FlashcardData>({
  type: 'FLASHCARD',

  generate({ word, direction }): StoredQuestion<FlashcardData> {
    const wordToMeaning = direction === 'WORD_TO_MEANING';
    return {
      version: 1,
      direction,
      wordIds: [word.id],
      data: {
        front: wordToMeaning ? word.targetTerm : word.nativeTerm,
        back: wordToMeaning ? word.nativeTerm : word.targetTerm,
        transliteration: word.transliteration,
        exampleSentence: word.exampleSentence,
        exampleTranslation: word.exampleTranslation,
      },
    };
  },

  toClientView(stored) {
    return {
      direction: stored.direction,
      ...stored.data,
      ratings: FLASHCARD_RATINGS,
    };
  },

  mark({ stored, answer }) {
    const { rating } = requireObject(answer, 'a rating');
    if (!FLASHCARD_RATINGS.includes(rating as FlashcardRating)) {
      throw new BadRequestException(
        `"rating" must be one of ${FLASHCARD_RATINGS.join(', ')}.`,
      );
    }
    return [
      {
        ...markForRating(rating as FlashcardRating),
        vocabularyItemId: stored.wordIds[0],
        userAnswer: rating as string,
        expectedAnswer: stored.data.back,
      },
    ];
  },

  feedback(stored) {
    return {
      correctAnswer: stored.data.back,
      exampleSentence: stored.data.exampleSentence,
      exampleTranslation: stored.data.exampleTranslation,
    };
  },
});
