import { BadRequestException } from '@nestjs/common';
import { markTypedAnswer } from '../answer-marking';
import { getMarkingRules } from '../marking-rules';
import {
  defineQuestionType,
  requireObject,
  StoredQuestion,
} from './question-type';

/**
 * A typed answer: shown the word and asked for its meaning, or shown the meaning and asked for
 * the word, and the learner types it. How an answer is judged (case, punctuation, near misses,
 * the script it must be in) is the marking code's job, by the language the answer is written in.
 */
interface TypedAnswerData {
  prompt: string;
  // The stored term the answer is checked against. It can list alternatives ("Hi / Hello").
  expected: string;
  // The language the learner answers in.
  answerLanguageCode: string;
  exampleSentence: string | null;
  exampleTranslation: string | null;
}

// A very long answer is not a real answer to a vocabulary question.
const MAX_ANSWER_LENGTH = 200;

export const typedAnswerQuestionType = defineQuestionType<TypedAnswerData>({
  // This is the typed-answer type: the proficiency weight for it is the highest.
  type: 'TRANSLATION',

  generate({ word, direction, languages }): StoredQuestion<TypedAnswerData> {
    const wordToMeaning = direction === 'WORD_TO_MEANING';
    return {
      version: 1,
      direction,
      wordIds: [word.id],
      data: {
        prompt: wordToMeaning ? word.targetTerm : word.nativeTerm,
        expected: wordToMeaning ? word.nativeTerm : word.targetTerm,
        answerLanguageCode: wordToMeaning
          ? languages.nativeLanguageCode
          : languages.targetLanguageCode,
        exampleSentence: word.exampleSentence,
        exampleTranslation: word.exampleTranslation,
      },
    };
  },

  // What the screen needs to show the question and the right kind of input. The expected answer
  // is not sent: the learner finds out by answering.
  toClientView(stored) {
    const script = getMarkingRules(
      stored.data.answerLanguageCode,
    ).requiredScript;
    return {
      direction: stored.direction,
      prompt: stored.data.prompt,
      answerLanguageCode: stored.data.answerLanguageCode,
      // The name of the script the answer has to be in, or null if any will do.
      requiredScript: script?.name ?? null,
    };
  },

  mark({ stored, answer }) {
    const { text } = requireObject(answer, 'your answer');
    if (typeof text !== 'string') {
      throw new BadRequestException('"text" must be your typed answer.');
    }
    if (text.length > MAX_ANSWER_LENGTH) {
      throw new BadRequestException(
        `Your answer can be at most ${MAX_ANSWER_LENGTH} characters.`,
      );
    }
    const result = markTypedAnswer({
      answer: text,
      expected: stored.data.expected,
      answerLanguageCode: stored.data.answerLanguageCode,
    });
    return [
      {
        ...result,
        vocabularyItemId: stored.wordIds[0],
        userAnswer: text,
        expectedAnswer: stored.data.expected,
      },
    ];
  },

  feedback(stored) {
    return {
      correctAnswer: stored.data.expected,
      exampleSentence: stored.data.exampleSentence,
      exampleTranslation: stored.data.exampleTranslation,
    };
  },
});
