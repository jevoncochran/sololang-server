import type { PartOfSpeech } from '../../generated/prisma/enums';

/**
 * How a word or phrase is capitalized when it goes into the bank, so "LAKE" and "Lake" are saved
 * as "lake" and "nice to meet you" as "Nice to meet you".
 *
 * Whether something is a word or an expression comes from its part of speech:
 *
 *  - A phrase is an expression, and so is anything that ends like a sentence ("Fine.", "Where
 *    are you from?"). An expression starts with a capital letter and keeps the rest as it was
 *    written, so a name inside it survives ("My name is Jevon"). If it was typed entirely in
 *    capitals it is first lowercased.
 *  - Any other part of speech is a word and is lowercase, even with several words ("to eat",
 *    "ice cream", "the lake").
 *  - With no part of speech, or "other", more than one word means an expression.
 *  - A language whose nouns are always capitalized (German) keeps that: a single noun gets a
 *    capital first letter and every other single word is lowercase.
 *  - Writing without upper and lower case (Arabic, Chinese, ...) is left alone.
 *
 * This is for the word or phrase and its meaning only. Never use it on a transliteration: in the
 * Arabic scheme a capital letter means a heavy consonant, so "SaHraa'" is not "sahraa'".
 */

// Languages that capitalize every noun.
const NOUNS_ARE_CAPITALIZED = new Set(['de', 'lb']);

function languageKey(code: string): string {
  return code.trim().toLowerCase().split(/[-_]/)[0];
}

// Lowercasing and capitalizing follow the language (Turkish "I" is not "i").
function lower(text: string, locale: string): string {
  try {
    return text.toLocaleLowerCase(locale || undefined);
  } catch {
    return text.toLowerCase();
  }
}

function upper(text: string, locale: string): string {
  try {
    return text.toLocaleUpperCase(locale || undefined);
  } catch {
    return text.toUpperCase();
  }
}

// Capitalizes the first letter, even if the text starts with punctuation ("¿donde estas?").
function capitalizeFirstLetter(text: string, locale: string): string {
  const match = /\p{L}/u.exec(text);
  if (!match) return text;
  const letter = match[0];
  const capital = upper(letter, locale);
  // A letter whose capital is longer (the German sharp s) is left as it is.
  if (capital.length !== letter.length) return text;
  return (
    text.slice(0, match.index) +
    capital +
    text.slice(match.index + letter.length)
  );
}

// Ends like a sentence: . ! ? and their equivalents, with any closing quote or bracket after.
const SENTENCE_END =
  /[.!?\u2026\u203d\u061f\u3002\uff01\uff1f]["')\]\u00bb\u201d\u2019]*$/u;

function isExpression(
  text: string,
  wordCount: number,
  partOfSpeech: PartOfSpeech | undefined,
): boolean {
  if (SENTENCE_END.test(text)) return true;
  if (partOfSpeech === 'PHRASE') return true;
  // Not known what it is, so go by how long it is.
  if (partOfSpeech === undefined || partOfSpeech === 'OTHER')
    return wordCount > 1;
  return false;
}

export function normalizeTermCase(
  text: string,
  options: { languageCode: string; partOfSpeech?: PartOfSpeech },
): string {
  const tidy = text.normalize('NFC').split(/\s+/).filter(Boolean).join(' ');
  const language = languageKey(options.languageCode);

  // No upper and lower case in this writing, so there is nothing to change.
  if (lower(tidy, language) === upper(tidy, language)) return tidy;

  // Words that contain a letter; "/" and "-" on their own don't count.
  const wordCount = tidy
    .split(' ')
    .filter((word) => /\p{L}/u.test(word)).length;
  const wasShouted = tidy === upper(tidy, language);

  if (isExpression(tidy, wordCount, options.partOfSpeech)) {
    return capitalizeFirstLetter(
      wasShouted ? lower(tidy, language) : tidy,
      language,
    );
  }

  if (NOUNS_ARE_CAPITALIZED.has(language) && options.partOfSpeech === 'NOUN') {
    // A single noun has a capital. With several words (an article and a noun, say) we can't tell
    // which are nouns, so it is left as written unless it was typed entirely in capitals.
    if (wordCount <= 1)
      return capitalizeFirstLetter(lower(tidy, language), language);
    return wasShouted
      ? capitalizeFirstLetter(lower(tidy, language), language)
      : tidy;
  }

  return lower(tidy, language);
}
