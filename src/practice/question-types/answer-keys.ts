import { acceptedAnswers, normalizeAnswer } from '../answer-marking';
import type { MarkingRules } from '../marking-rules';

/**
 * Every spelling that counts as the same thing as `text`, in comparison form: each side of a
 * slash, with and without a bracketed note, ignoring case, punctuation and (by language)
 * marks. Used to tell whether two words could be mistaken for each other.
 */
export function answerKeys(text: string, rules: MarkingRules): string[] {
  return acceptedAnswers(text)
    .map((accepted) => normalizeAnswer(accepted, rules))
    .filter(Boolean);
}

export function keysOverlap(a: string[], b: string[]): boolean {
  return a.some((key) => b.includes(key));
}
