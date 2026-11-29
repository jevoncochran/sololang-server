import { BadRequestException } from '@nestjs/common';
import { ExerciseType, PartOfSpeech } from '../../../generated/prisma/enums';
import type { MarkResult } from '../answer-marking';
import type { QuestionDirection } from '../question-direction';

/**
 * A kind of question (flashcard, multiple choice, ...). The session engine knows nothing about
 * any particular kind: it asks the kind to build a question for a word, to show it, to mark an
 * answer, and to explain the right answer. To add a kind, write one file here and register it
 * in index.ts.
 */

// The parts of a vocabulary item a question can be built from.
export interface WordSnapshot {
  id: string;
  targetTerm: string;
  nativeTerm: string;
  transliteration: string | null;
  exampleSentence: string | null;
  exampleTranslation: string | null;
  partOfSpeech: PartOfSpeech;
  // The categories the word is in, so a kind of question can pick similar words.
  categoryIds: string[];
}

// The two languages in play, as codes: the language being learned and the learner's own.
export interface LanguageContext {
  targetLanguageCode: string;
  nativeLanguageCode: string;
}

// What is saved in Exercise.content. It holds the right answer too, so it is never sent to the
// learner as it is: toClientView decides what they see.
export interface StoredQuestion<Data extends object = object> {
  version: 1;
  direction: QuestionDirection;
  // The words this question is about (one for most kinds, several for matching).
  wordIds: string[];
  data: Data;
}

// The mark for one word in an answered question.
export interface WordMark extends MarkResult {
  vocabularyItemId: string;
  // What the learner answered, as text, and what the right answer was.
  userAnswer: string;
  expectedAnswer: string | null;
}

// Shown after an answer so the learner sees the right answer in context.
export interface QuestionFeedback {
  correctAnswer: string;
  exampleSentence: string | null;
  exampleTranslation: string | null;
  // For a question about several words (matching): each right pair, in the order of the marks.
  pairs?: { left: string; right: string }[];
}

// Everything a kind of question can use to build a question for one word.
export interface GenerateInput {
  word: WordSnapshot;
  direction: QuestionDirection;
  // All of the learner's words in this language, for kinds that need other words (such as wrong
  // options in multiple choice).
  bank: WordSnapshot[];
  languages: LanguageContext;
  // The other words this session has chosen and not yet used in a question. A kind that covers
  // several words at once (matching) groups `word` with some of these, and only these, so a
  // session on red words stays on red words. Kinds that ask about one word ignore it.
  pool?: WordSnapshot[];
  // Injectable so tests are repeatable.
  random?: () => number;
}

export interface QuestionType<Data extends object> {
  type: ExerciseType;

  // Builds the question for a word, or null when this kind can't be built for it (for example
  // fill-in-the-blank needs an example sentence).
  generate(input: GenerateInput): StoredQuestion<Data> | null;

  // What the learner is shown. Must not give away the answer unless the kind is self-rated.
  toClientView(stored: StoredQuestion<Data>): object;

  // Marks the learner's answer. `answer` is whatever the client sent, so it must be validated.
  mark(input: {
    stored: StoredQuestion<Data>;
    answer: unknown;
    languages: LanguageContext;
  }): WordMark[];

  // The right answer, for feedback.
  feedback(stored: StoredQuestion<Data>): QuestionFeedback;
}

// The same thing without the kind's own data type, which is how the engine holds them.
export interface RuntimeQuestionType {
  type: ExerciseType;
  generate: (input: GenerateInput) => StoredQuestion | null;
  toClientView: (stored: StoredQuestion) => object;
  mark: (input: {
    stored: StoredQuestion;
    answer: unknown;
    languages: LanguageContext;
  }) => WordMark[];
  feedback: (stored: StoredQuestion) => QuestionFeedback;
}

/**
 * Wraps a kind of question for the engine. The stored content comes back from the database as
 * untyped JSON; it was written by this same kind, so it is read back as that kind's data type.
 */
export function defineQuestionType<Data extends object>(
  kind: QuestionType<Data>,
): RuntimeQuestionType {
  const typed = (stored: StoredQuestion) => stored as StoredQuestion<Data>;
  return {
    type: kind.type,
    generate: (input) => kind.generate(input),
    toClientView: (stored) => kind.toClientView(typed(stored)),
    mark: (input) => kind.mark({ ...input, stored: typed(input.stored) }),
    feedback: (stored) => kind.feedback(typed(stored)),
  };
}

export function requireObject(
  answer: unknown,
  what: string,
): Record<string, unknown> {
  if (typeof answer !== 'object' || answer === null || Array.isArray(answer)) {
    throw new BadRequestException(`Send ${what} as an object in "answer".`);
  }
  return answer as Record<string, unknown>;
}
