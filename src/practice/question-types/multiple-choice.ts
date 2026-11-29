import { BadRequestException } from '@nestjs/common';
import { getMarkingRules } from '../marking-rules';
import { answerKeys, keysOverlap } from './answer-keys';
import { shuffled } from '../session-plan';
import {
  defineQuestionType,
  requireObject,
  StoredQuestion,
  WordSnapshot,
} from './question-type';

/**
 * Multiple choice: one right answer among a few wrong ones taken from the learner's other
 * words. The wrong ones are chosen to be plausible (same part of speech, or the same category),
 * and never ones that would also be right: a word with the same meaning, or one whose answer is
 * the same as the right answer.
 */
interface MultipleChoiceData {
  prompt: string;
  options: string[];
  correctIndex: number;
  exampleSentence: string | null;
  exampleTranslation: string | null;
}

// Four options when the bank has enough different words, fewer when it doesn't.
const OPTION_COUNT = 4;

export const multipleChoiceQuestionType =
  defineQuestionType<MultipleChoiceData>({
    type: 'MULTIPLE_CHOICE',

    generate({
      word,
      direction,
      bank,
      languages,
      random = Math.random,
    }): StoredQuestion<MultipleChoiceData> | null {
      const wordToMeaning = direction === 'WORD_TO_MEANING';
      // The answer is written in one language and the prompt in the other.
      const answerOf = (w: WordSnapshot) =>
        wordToMeaning ? w.nativeTerm : w.targetTerm;
      const promptOf = (w: WordSnapshot) =>
        wordToMeaning ? w.targetTerm : w.nativeTerm;
      const answerRules = getMarkingRules(
        wordToMeaning
          ? languages.nativeLanguageCode
          : languages.targetLanguageCode,
      );
      const promptRules = getMarkingRules(
        wordToMeaning
          ? languages.targetLanguageCode
          : languages.nativeLanguageCode,
      );

      const correctText = answerOf(word);
      const correctKeys = answerKeys(correctText, answerRules);
      const promptKeys = answerKeys(promptOf(word), promptRules);

      const candidates = bank
        .filter((other) => other.id !== word.id && answerOf(other).trim())
        // Not an option if it would also be a right answer to this prompt. (An option that
        // reads the same as the right answer is skipped below, as is any repeated option.)
        .filter(
          (other) =>
            !keysOverlap(answerKeys(promptOf(other), promptRules), promptKeys),
        )
        .map((other) => ({
          text: answerOf(other),
          similarity:
            Number(other.partOfSpeech === word.partOfSpeech) +
            Number(
              other.categoryIds.some((id) => word.categoryIds.includes(id)),
            ),
        }));

      // The most similar first, in a random order among equals.
      const ordered = shuffled(candidates, random).sort(
        (a, b) => b.similarity - a.similarity,
      );
      const used = [...correctKeys];
      const wrong: string[] = [];
      for (const candidate of ordered) {
        if (wrong.length >= OPTION_COUNT - 1) break;
        const keys = answerKeys(candidate.text, answerRules);
        if (keysOverlap(keys, used)) continue; // two options that read the same
        used.push(...keys);
        wrong.push(candidate.text);
      }
      if (wrong.length === 0) return null;

      const options = shuffled([correctText, ...wrong], random);
      return {
        version: 1,
        direction,
        wordIds: [word.id],
        data: {
          prompt: promptOf(word),
          options,
          correctIndex: options.indexOf(correctText),
          exampleSentence: word.exampleSentence,
          exampleTranslation: word.exampleTranslation,
        },
      };
    },

    // The right answer is not sent: the learner finds out by answering.
    toClientView(stored) {
      return {
        direction: stored.direction,
        prompt: stored.data.prompt,
        options: stored.data.options,
      };
    },

    mark({ stored, answer }) {
      const { optionIndex } = requireObject(answer, 'the option you chose');
      const { options, correctIndex } = stored.data;
      if (
        typeof optionIndex !== 'number' ||
        !Number.isInteger(optionIndex) ||
        optionIndex < 0 ||
        optionIndex >= options.length
      ) {
        throw new BadRequestException(
          `"optionIndex" must be a whole number from 0 to ${options.length - 1}.`,
        );
      }
      const isRight = optionIndex === correctIndex;
      return [
        {
          verdict: isRight ? 'CORRECT' : 'INCORRECT',
          outcome: isRight ? 1 : 0,
          matchedAnswer: options[correctIndex],
          nearMissReason: null,
          vocabularyItemId: stored.wordIds[0],
          userAnswer: options[optionIndex],
          expectedAnswer: options[correctIndex],
        },
      ];
    },

    feedback(stored) {
      return {
        correctAnswer: stored.data.options[stored.data.correctIndex],
        exampleSentence: stored.data.exampleSentence,
        exampleTranslation: stored.data.exampleTranslation,
      };
    },
  });
