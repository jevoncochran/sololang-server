import { normalizeTerm } from '../../vocabulary-items/normalize-term';
import type { MarkingRules } from './index';

// Code points are written as hex numbers on purpose; see normalize-term.ts.
const cp = String.fromCodePoint;
const ARABIC_LETTERS = new RegExp(
  `[${cp(0x0621)}-${cp(0x064a)}${cp(0x066e)}-${cp(0x06d3)}]`,
  'u',
);
const TA_MARBUTA = cp(0x0629);
const HA = cp(0x0647);
const DEFINITE_ARTICLE = cp(0x0627) + cp(0x0644); // "al-"

function replaceEnding(text: string, from: string, to: string): string | null {
  return text.endsWith(from) ? text.slice(0, -from.length) + to : null;
}

function withoutArticle(text: string): string | null {
  // Keep at least two letters, so a word that merely starts with the same letters isn't cut.
  return text.startsWith(DEFINITE_ARTICLE) &&
    text.length - DEFINITE_ARTICLE.length >= 2
    ? text.slice(DEFINITE_ARTICLE.length)
    : null;
}

export const arabicRules: MarkingRules = {
  // Drops vowel marks and unifies alef forms and look-alike letters.
  normalize: normalizeTerm,

  requiredScript: {
    name: 'Arabic script',
    hasLetters: (text) => ARABIC_LETTERS.test(text),
  },

  // Arabic words are short, so one different letter is more often a different word.
  typoMinLength: 7,

  isMinorSpellingVariant: (answer, expected) =>
    // Ending a word with ha instead of ta marbuta (or the other way round), a very common slip.
    answer === replaceEnding(expected, TA_MARBUTA, HA) ||
    answer === replaceEnding(expected, HA, TA_MARBUTA) ||
    // Leaving out, or adding, the definite article.
    answer === withoutArticle(expected) ||
    expected === withoutArticle(answer),
};
