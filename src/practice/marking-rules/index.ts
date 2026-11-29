import { arabicRules } from './arabic';

/**
 * Anything that depends on the language an answer is written in lives here, one file per
 * language, so the marking code in answer-marking.ts stays free of language-specific logic. To
 * support a language's quirks, add a file next to arabic.ts and register it below. A language
 * with no entry is marked with the generic rules only.
 */
export interface MarkingRules {
  // Turns text into a comparison key (for example by dropping marks that don't change the
  // word). Without this, only generic tidying is done: case, spacing and punctuation.
  normalize?: (text: string) => string;

  // If set, an answer in this language must be written in this script. An answer with letters
  // but none from the script (a pronunciation guide typed in Latin letters, say) is rejected as
  // being in the wrong script instead of being marked wrong.
  requiredScript?: { name: string; hasLetters: (text: string) => boolean };

  // The shortest word, in letters, in which one typo is forgiven. Shorter words are exact only,
  // because one different letter is usually a different word. Default 5.
  typoMinLength?: number;

  // True when two comparison keys differ only by a minor spelling variation that is specific to
  // the language, and so deserve partial credit instead of counting as wrong.
  isMinorSpellingVariant?: (answer: string, expected: string) => boolean;
}

const RULES_BY_LANGUAGE: Record<string, MarkingRules> = {
  ar: arabicRules,
};

const NO_SPECIAL_RULES: MarkingRules = {};

// "ar-EG", "AR" and "ar_EG" are all "ar".
export function languageKey(code: string): string {
  return code.trim().toLowerCase().split(/[-_]/)[0];
}

export function getMarkingRules(languageCode: string): MarkingRules {
  return RULES_BY_LANGUAGE[languageKey(languageCode)] ?? NO_SPECIAL_RULES;
}
