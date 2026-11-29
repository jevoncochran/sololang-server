import {
  acceptedAnswers,
  dontRememberAnswer,
  markTypedAnswer,
  normalizeAnswer,
  skippedQuestion,
} from './answer-marking';
import { getMarkingRules, MarkingRules } from './marking-rules';

const sw = (answer: string, expected: string) =>
  markTypedAnswer({ answer, expected, answerLanguageCode: 'sw' });
const en = (answer: string, expected: string) =>
  markTypedAnswer({ answer, expected, answerLanguageCode: 'en' });
const ar = (answer: string, expected: string) =>
  markTypedAnswer({ answer, expected, answerLanguageCode: 'ar' });

describe('acceptedAnswers', () => {
  it('accepts either side of a slash', () => {
    expect(acceptedAnswers('Hi / Hello')).toEqual(['Hi', 'Hello']);
  });

  it('treats a note in brackets as optional', () => {
    expect(acceptedAnswers('Hi / Hello (formal)')).toEqual([
      'Hi',
      'Hello (formal)',
      'Hello',
    ]);
  });

  it('splits on semicolons but not on commas inside a phrase', () => {
    expect(acceptedAnswers('Good evening, everyone; Good night')).toEqual([
      'Good evening, everyone',
      'Good night',
    ]);
  });

  it('keeps a single answer as it is and skips empty parts', () => {
    expect(acceptedAnswers('Thank you')).toEqual(['Thank you']);
    expect(acceptedAnswers(' / Thank you / ')).toEqual(['Thank you']);
  });
});

describe('normalizeAnswer', () => {
  const generic = getMarkingRules('sw');
  const arabic = getMarkingRules('ar');

  it('ignores case, spacing and punctuation', () => {
    expect(normalizeAnswer('  Habari   ya JIONI! ', generic)).toBe(
      'habari ya jioni',
    );
    expect(normalizeAnswer('Where are you from?', generic)).toBe(
      'where are you from',
    );
    expect(normalizeAnswer('Jina langu ni...', generic)).toBe('jina langu ni');
  });

  it('ignores apostrophes instead of splitting words', () => {
    expect(normalizeAnswer("don't", generic)).toBe(
      normalizeAnswer('dont', generic),
    );
    expect(normalizeAnswer('don\u2019t', generic)).toBe(
      normalizeAnswer('dont', generic),
    );
  });

  it('ignores Arabic vowel marks and alef forms, for Arabic', () => {
    expect(normalizeAnswer('مَطْبَخ', arabic)).toBe(
      normalizeAnswer('مطبخ', arabic),
    );
    expect(normalizeAnswer('أرض', arabic)).toBe(normalizeAnswer('ارض', arabic));
  });

  it('does not apply Arabic rules to other languages', () => {
    expect(normalizeAnswer('أرض', generic)).not.toBe(
      normalizeAnswer('ارض', generic),
    );
  });
});

describe('markTypedAnswer: correct', () => {
  it('accepts the exact answer', () => {
    expect(sw('Asante', 'Asante')).toMatchObject({
      verdict: 'CORRECT',
      outcome: 1,
    });
  });

  it('ignores case and punctuation', () => {
    expect(sw('habari ya jioni', 'Habari ya jioni!').verdict).toBe('CORRECT');
    expect(en('where are you from', 'Where are you from?').verdict).toBe(
      'CORRECT',
    );
    expect(sw('tuonane tena', 'Tuonane tena.').verdict).toBe('CORRECT');
  });

  it('accepts any alternative and reports which one matched', () => {
    expect(en('hello', 'Hi / Hello')).toMatchObject({
      verdict: 'CORRECT',
      matchedAnswer: 'Hello',
    });
    expect(en('Hi', 'Hi / Hello').verdict).toBe('CORRECT');
  });

  it('accepts an answer with or without the bracketed note', () => {
    expect(en('Hello', 'Hi / Hello (formal)').verdict).toBe('CORRECT');
    expect(en('hello formal', 'Hi / Hello (formal)').verdict).toBe('CORRECT');
  });

  it('accepts the stem of a phrase with a blank, or the stem with the blank filled in', () => {
    expect(sw('Jina langu ni', 'Jina langu ni...').verdict).toBe('CORRECT');
    expect(sw('Jina langu ni Jevon', 'Jina langu ni...').verdict).toBe(
      'CORRECT',
    );
    expect(sw('Jina langu', 'Jina langu ni...').verdict).not.toBe('CORRECT');
  });

  it('accepts Arabic with or without vowel marks and with any alef form', () => {
    expect(ar('مَطْبَخ', 'مطبخ').verdict).toBe('CORRECT');
    expect(ar('ارض', 'أرض').verdict).toBe('CORRECT');
  });

  it('lets a correct alternative beat a near miss on another', () => {
    expect(en('hello', 'Hello / Hellos').verdict).toBe('CORRECT');
  });
});

describe('markTypedAnswer: near misses', () => {
  it('forgives missing accents', () => {
    expect(
      markTypedAnswer({
        answer: 'cafe',
        expected: 'café',
        answerLanguageCode: 'fr',
      }),
    ).toMatchObject({
      verdict: 'NEAR_MISS',
      outcome: 0.5,
      nearMissReason: 'MISSING_ACCENTS',
    });
  });

  it('forgives one typo in a longer word', () => {
    expect(sw('kitaby', 'kitabu')).toMatchObject({
      verdict: 'NEAR_MISS',
      outcome: 0.5,
      nearMissReason: 'TYPO',
      matchedAnswer: 'kitabu',
    });
  });

  it('forgives a typo in a long phrase', () => {
    expect(
      sw('Ninafuraha kukutana nawewe', 'Ninafuraha kukutana na wewe').verdict,
    ).toBe('NEAR_MISS');
  });

  it('does not forgive a different short word', () => {
    expect(en('free', 'tree').verdict).toBe('INCORRECT');
    expect(en('car', 'cat').verdict).toBe('INCORRECT');
  });

  it('does not call a wrong answer a near miss', () => {
    expect(sw('Kwaheri', 'Asante').verdict).toBe('INCORRECT');
  });

  it('forgives Arabic ending a word with ha instead of ta marbuta, as a minor spelling slip', () => {
    expect(ar('مدرسه', 'مدرسة')).toMatchObject({
      verdict: 'NEAR_MISS',
      nearMissReason: 'MINOR_SPELLING',
    });
  });

  it('forgives a missing or added Arabic definite article, as a minor spelling slip', () => {
    expect(ar('مطبخ', 'المطبخ')).toMatchObject({
      verdict: 'NEAR_MISS',
      nearMissReason: 'MINOR_SPELLING',
    });
    expect(ar('المطبخ', 'مطبخ').nearMissReason).toBe('MINOR_SPELLING');
  });

  it('does not forgive a one-letter difference in a short Arabic word', () => {
    expect(ar('كلب', 'كتب').verdict).toBe('INCORRECT');
  });
});

describe('markTypedAnswer: Arabic must be in Arabic script', () => {
  it('rejects a pronunciation guide typed for an Arabic answer', () => {
    expect(ar('mustanqa3', 'مستنقع')).toMatchObject({
      verdict: 'WRONG_SCRIPT',
      outcome: 0,
    });
  });

  it('does not apply when the answer is in another language', () => {
    expect(en('kitchen', 'Kitchen').verdict).toBe('CORRECT');
  });

  it('works for a regional language code', () => {
    expect(
      markTypedAnswer({
        answer: 'matbakh',
        expected: 'مطبخ',
        answerLanguageCode: 'ar-EG',
      }).verdict,
    ).toBe('WRONG_SCRIPT');
  });

  it('marks Arabic with Arabic letters normally', () => {
    expect(ar('مطبخ', 'مطبخ').verdict).toBe('CORRECT');
    expect(ar('شجرة', 'مطبخ').verdict).toBe('INCORRECT');
  });
});

describe('markTypedAnswer: language rules are kept per language', () => {
  it('does not apply Arabic spelling rules to other languages', () => {
    // The same letters that are forgiven in an Arabic answer are just wrong in Swahili.
    expect(ar('غرفه', 'غرفة').verdict).toBe('NEAR_MISS');
    expect(sw('غرفه', 'غرفة').verdict).toBe('INCORRECT');
    expect(sw('مطبخ', 'المطبخ').verdict).toBe('INCORRECT');
    // Vowel marks are not ignored outside Arabic: only the generic "accents" rule applies,
    // so this is a near miss, not an exact match.
    expect(sw('مَطْبَخ', 'مطبخ')).toMatchObject({
      verdict: 'NEAR_MISS',
      nearMissReason: 'MISSING_ACCENTS',
    });
  });

  it("applies a script requirement from any language's rules, not only Arabic", () => {
    const cyrillic: MarkingRules = {
      requiredScript: {
        name: 'Cyrillic',
        hasLetters: (text) => /\p{Script=Cyrillic}/u.test(text),
      },
    };
    const mark = (answer: string) =>
      markTypedAnswer({
        answer,
        expected: 'привет',
        answerLanguageCode: 'ru',
        rules: cyrillic,
      });
    expect(mark('privet').verdict).toBe('WRONG_SCRIPT');
    expect(mark('привет').verdict).toBe('CORRECT');
  });

  it("applies spelling variants from a language's own rules", () => {
    const british: MarkingRules = {
      isMinorSpellingVariant: (answer, expected) =>
        answer.replace('our', 'or') === expected.replace('our', 'or'),
    };
    const result = markTypedAnswer({
      answer: 'colour',
      expected: 'color',
      answerLanguageCode: 'en-GB',
      rules: british,
    });
    expect(result).toMatchObject({
      verdict: 'NEAR_MISS',
      nearMissReason: 'MINOR_SPELLING',
    });
  });

  it('uses only the generic rules for a language with no special rules', () => {
    expect(getMarkingRules('sw')).toEqual({});
    expect(getMarkingRules('xx')).toEqual({});
  });

  it("finds a language's rules however its code is written", () => {
    expect(getMarkingRules('AR')).toBe(getMarkingRules('ar'));
    expect(getMarkingRules('ar-EG')).toBe(getMarkingRules('ar'));
    expect(getMarkingRules('ar_EG')).toBe(getMarkingRules('ar'));
  });
});

describe('markTypedAnswer: nothing to compare', () => {
  it('treats an empty answer as wrong', () => {
    expect(sw('   ', 'Asante')).toMatchObject({
      verdict: 'INCORRECT',
      outcome: 0,
    });
    expect(sw('?!', 'Asante').verdict).toBe('INCORRECT');
  });

  it('counts "I don\'t remember" as wrong, not as skipped', () => {
    expect(dontRememberAnswer()).toEqual({
      verdict: 'INCORRECT',
      outcome: 0,
      matchedAnswer: null,
      nearMissReason: null,
    });
  });

  it('keeps SKIPPED for a question that was skipped, with nothing to score', () => {
    expect(skippedQuestion()).toEqual({
      verdict: 'SKIPPED',
      outcome: null,
      matchedAnswer: null,
      nearMissReason: null,
    });
  });
});
