import { getMarkingRules, MarkingRules } from './marking-rules';

/**
 * Marking a typed answer. Pure functions, no database: the same rules mark "meaning to word"
 * answers (written in the language being learned) and "word to meaning" answers (written in the
 * learner's native language). Nothing here is specific to one language: those details are in
 * marking-rules/, chosen by the language the answer is written in.
 *
 * Outcomes feed the proficiency update: 1 = right, 0.5 = a near miss, 0 = wrong, and null =
 * nothing to score.
 */

export type AnswerVerdict =
  | 'CORRECT'
  | 'NEAR_MISS'
  // Wrong, including "I don't remember".
  | 'INCORRECT'
  // The question was skipped, not answered. Nothing is scored.
  | 'SKIPPED'
  // The answer had to be in a particular script but was typed in another (for example Arabic
  // answered with a pronunciation guide). Callers decide whether to let the learner try again.
  | 'WRONG_SCRIPT';

// Why an answer counted as a near miss, so the feedback can say what to fix.
export type NearMissReason =
  // The right letters but accents are missing.
  | 'MISSING_ACCENTS'
  // One or two letters off in a longer word.
  | 'TYPO'
  // A small spelling variation (the language's own rules decide which).
  | 'MINOR_SPELLING';

export interface MarkResult {
  verdict: AnswerVerdict;
  // null when there is nothing to score (the question was skipped).
  outcome: 0 | 0.5 | 1 | null;
  // The accepted answer that the learner's answer matched or came closest to.
  matchedAnswer: string | null;
  nearMissReason: NearMissReason | null;
}

const APOSTROPHES = new RegExp(
  `[${String.fromCodePoint(0x27)}${String.fromCodePoint(0x2019)}${String.fromCodePoint(0x2bc)}]`,
  'g',
);
const DEFAULT_TYPO_MIN_LENGTH = 5;
const TWO_TYPOS_MIN_LENGTH = 12;

/**
 * A comparison key for an answer: ignores case, spacing, punctuation and apostrophes, plus
 * whatever the language's rules ignore. Never store or show it.
 */
export function normalizeAnswer(text: string, rules: MarkingRules): string {
  const base = rules.normalize ? rules.normalize(text) : text.normalize('NFC');
  return base
    .toLowerCase()
    .replace(APOSTROPHES, '')
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC');
}

/**
 * The answers that count as right for one stored term. "Hi / Hello" accepts either word, and a
 * note in brackets is optional: "Hello (formal)" accepts "Hello (formal)" and "Hello".
 */
export function acceptedAnswers(expected: string): string[] {
  const accepted = new Set<string>();
  for (const part of expected.split(/[/;]/)) {
    const answer = part.trim();
    if (!answer) continue;
    accepted.add(answer);
    const withoutNote = answer.replace(/\s*\([^)]*\)/g, '').trim();
    if (withoutNote) accepted.add(withoutNote);
  }
  return [...accepted];
}

function levenshtein(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j];
      previous[j] = Math.min(
        previous[j] + 1,
        previous[j - 1] + 1,
        diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diagonal = above;
    }
  }
  return previous[b.length];
}

function nearMissReason(
  answer: string,
  key: string,
  rules: MarkingRules,
): NearMissReason | null {
  if (stripAccents(answer) === stripAccents(key)) return 'MISSING_ACCENTS';
  if (rules.isMinorSpellingVariant?.(answer, key)) return 'MINOR_SPELLING';

  // Typos are only forgiven in longer answers: in a short word one different letter is usually
  // a different word ("tree" and "free").
  const minLength = rules.typoMinLength ?? DEFAULT_TYPO_MIN_LENGTH;
  const allowed =
    key.length >= TWO_TYPOS_MIN_LENGTH ? 2 : key.length >= minLength ? 1 : 0;
  const distance = levenshtein(answer, key);
  return distance > 0 && distance <= allowed ? 'TYPO' : null;
}

const INCORRECT: MarkResult = {
  verdict: 'INCORRECT',
  outcome: 0,
  matchedAnswer: null,
  nearMissReason: null,
};

/**
 * Marks a typed answer against the stored term it is meant to be.
 *
 * @param answerLanguageCode the language the answer is written in: the language being learned
 *   for "meaning to word", the learner's native language for "word to meaning".
 * @param rules the language's marking rules. Defaults to the registered rules for
 *   `answerLanguageCode`; only tests need to pass their own.
 */
export function markTypedAnswer(input: {
  answer: string;
  expected: string;
  answerLanguageCode: string;
  rules?: MarkingRules;
}): MarkResult {
  const rules = input.rules ?? getMarkingRules(input.answerLanguageCode);
  const answer = normalizeAnswer(input.answer, rules);

  const script = rules.requiredScript;
  if (
    script &&
    !script.hasLetters(input.answer) &&
    /\p{L}/u.test(input.answer)
  ) {
    return {
      verdict: 'WRONG_SCRIPT',
      outcome: 0,
      matchedAnswer: null,
      nearMissReason: null,
    };
  }
  if (!answer) return INCORRECT;

  let nearMiss: MarkResult | null = null;
  for (const accepted of acceptedAnswers(input.expected)) {
    const key = normalizeAnswer(accepted, rules);
    if (!key) continue;

    // "My name is..." accepts the stem on its own, or with something filled in after it.
    const hasBlank = /(\.\.\.|…)\s*$/.test(accepted.trim());
    if (answer === key || (hasBlank && answer.startsWith(`${key} `))) {
      return {
        verdict: 'CORRECT',
        outcome: 1,
        matchedAnswer: accepted,
        nearMissReason: null,
      };
    }

    const reason = nearMissReason(answer, key, rules);
    if (reason && !nearMiss) {
      nearMiss = {
        verdict: 'NEAR_MISS',
        outcome: 0.5,
        matchedAnswer: accepted,
        nearMissReason: reason,
      };
    }
  }

  return nearMiss ?? INCORRECT;
}

// "I don't remember": the learner gave up on the question. It counts as wrong.
export function dontRememberAnswer(): MarkResult {
  return INCORRECT;
}

// The learner skipped the question without answering it. Nothing is scored, so the word is
// left as it was.
export function skippedQuestion(): MarkResult {
  return {
    verdict: 'SKIPPED',
    outcome: null,
    matchedAnswer: null,
    nearMissReason: null,
  };
}
