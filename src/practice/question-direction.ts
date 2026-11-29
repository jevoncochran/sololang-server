// Which way a question goes:
//   WORD_TO_MEANING: shown the word, answer its meaning (recognizing it).
//   MEANING_TO_WORD: shown the meaning, answer with the word (producing it from memory).
export const QUESTION_DIRECTIONS = [
  'WORD_TO_MEANING',
  'MEANING_TO_WORD',
] as const;
export type QuestionDirection = (typeof QUESTION_DIRECTIONS)[number];

// What the learner chose on the start screen. BOTH mixes the two.
export type DirectionSetting = QuestionDirection | 'BOTH';

export function pickDirection(
  setting: DirectionSetting,
  random: () => number = Math.random,
): QuestionDirection {
  if (setting !== 'BOTH') return setting;
  return random() < 0.5 ? 'WORD_TO_MEANING' : 'MEANING_TO_WORD';
}
