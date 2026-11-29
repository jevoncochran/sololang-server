import { BadRequestException } from '@nestjs/common';
import { getMarkingRules } from '../marking-rules';
import { shuffled } from '../session-plan';
import { answerKeys, keysOverlap } from './answer-keys';
import {
  defineQuestionType,
  requireObject,
  StoredQuestion,
  WordSnapshot,
} from './question-type';

/**
 * Matching: a few words on one side and their meanings, shuffled, on the other, to be connected.
 * One question covers several words, taken from the words the session has chosen, and each pair
 * is marked on its own, so one slip doesn't sink the rest.
 *
 * "Left" is the side the learner is asked from (the word, or the meaning, by direction) and
 * "right" is what they match it to, in a shuffled order.
 */
interface MatchingData {
  // Left items, one per word, in the same order as the question's wordIds.
  left: string[];
  // Right items as they are shown (shuffled).
  right: string[];
  // For each left item, the index in `right` of its partner.
  partner: number[];
}

const MAX_PAIRS = 4;
// Two pairs would be a coin flip, so a question needs at least this many.
const MIN_PAIRS = 3;

export const matchingQuestionType = defineQuestionType<MatchingData>({
  type: 'MATCHING',

  generate({
    word,
    direction,
    languages,
    pool = [],
    random = Math.random,
  }): StoredQuestion<MatchingData> | null {
    const wordToMeaning = direction === 'WORD_TO_MEANING';
    const leftOf = (w: WordSnapshot) =>
      wordToMeaning ? w.targetTerm : w.nativeTerm;
    const rightOf = (w: WordSnapshot) =>
      wordToMeaning ? w.nativeTerm : w.targetTerm;
    const leftRules = getMarkingRules(
      wordToMeaning
        ? languages.targetLanguageCode
        : languages.nativeLanguageCode,
    );
    const rightRules = getMarkingRules(
      wordToMeaning
        ? languages.nativeLanguageCode
        : languages.targetLanguageCode,
    );

    // A word can join the group only if it could not be confused with one already in it, on
    // either side: two words that mean the same thing would each fit both partners.
    const group: WordSnapshot[] = [word];
    const leftKeys = [answerKeys(leftOf(word), leftRules)];
    const rightKeys = [answerKeys(rightOf(word), rightRules)];
    if (!leftKeys[0].length || !rightKeys[0].length) return null;

    for (const candidate of shuffled(pool, random)) {
      if (group.length >= MAX_PAIRS) break;
      if (candidate.id === word.id) continue;
      const left = answerKeys(leftOf(candidate), leftRules);
      const right = answerKeys(rightOf(candidate), rightRules);
      if (!left.length || !right.length) continue;
      if (leftKeys.some((keys) => keysOverlap(keys, left))) continue;
      if (rightKeys.some((keys) => keysOverlap(keys, right))) continue;
      group.push(candidate);
      leftKeys.push(left);
      rightKeys.push(right);
    }
    if (group.length < MIN_PAIRS) return null;

    // The right side in a random order; remember where each partner went.
    const order = shuffled(
      group.map((_, index) => index),
      random,
    );
    return {
      version: 1,
      direction,
      wordIds: group.map((w) => w.id),
      data: {
        left: group.map(leftOf),
        right: order.map((index) => rightOf(group[index])),
        partner: group.map((_, index) => order.indexOf(index)),
      },
    };
  },

  // Which partner belongs to which is not sent: the learner finds out by checking.
  toClientView(stored) {
    return {
      direction: stored.direction,
      left: stored.data.left,
      right: stored.data.right,
    };
  },

  // The answer is `matches`: for each left item, in order, the index of the right item the
  // learner connected it to (or -1 if they left it unmatched).
  mark({ stored, answer }) {
    const { matches } = requireObject(answer, 'your matches');
    const { left, right, partner } = stored.data;
    if (!Array.isArray(matches) || matches.length !== left.length) {
      throw new BadRequestException(
        `"matches" must list one choice for each of the ${left.length} items.`,
      );
    }
    const chosen: number[] = [];
    for (const match of matches) {
      if (
        typeof match !== 'number' ||
        !Number.isInteger(match) ||
        match < -1 ||
        match >= right.length
      ) {
        throw new BadRequestException(
          `Each match must be a whole number from -1 (none) to ${right.length - 1}.`,
        );
      }
      chosen.push(match);
    }
    const used = chosen.filter((index) => index >= 0);
    if (new Set(used).size !== used.length) {
      throw new BadRequestException(
        'Each item on the right can be matched only once.',
      );
    }

    // Each pair is marked on its own.
    return stored.wordIds.map((vocabularyItemId, index) => {
      const isRight = chosen[index] === partner[index];
      return {
        verdict: isRight ? 'CORRECT' : 'INCORRECT',
        outcome: isRight ? 1 : 0,
        matchedAnswer: right[partner[index]],
        nearMissReason: null,
        vocabularyItemId,
        userAnswer: chosen[index] >= 0 ? right[chosen[index]] : '',
        expectedAnswer: right[partner[index]],
      } as const;
    });
  },

  feedback(stored) {
    const { left, right, partner } = stored.data;
    const pairs = left.map((item, index) => ({
      left: item,
      right: right[partner[index]],
    }));
    return {
      correctAnswer: pairs
        .map((pair) => `${pair.left} = ${pair.right}`)
        .join('; '),
      exampleSentence: null,
      exampleTranslation: null,
      pairs,
    };
  },
});
