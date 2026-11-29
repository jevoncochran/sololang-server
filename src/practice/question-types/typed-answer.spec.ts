import { BadRequestException } from '@nestjs/common';
import { typedAnswerQuestionType as typed } from './typed-answer';
import type {
  LanguageContext,
  StoredQuestion,
  WordSnapshot,
} from './question-type';

const sw: LanguageContext = {
  targetLanguageCode: 'sw',
  nativeLanguageCode: 'en',
};
const ar: LanguageContext = {
  targetLanguageCode: 'ar',
  nativeLanguageCode: 'en',
};

const word = (
  targetTerm: string,
  nativeTerm: string,
  exampleSentence: string | null = `${targetTerm} sana.`,
): WordSnapshot => ({
  id: `id-${targetTerm}`,
  targetTerm,
  nativeTerm,
  transliteration: null,
  exampleSentence,
  exampleTranslation: exampleSentence ? `${nativeTerm}, very much.` : null,
  partOfSpeech: 'NOUN',
  categoryIds: [],
});

const build = (
  w: WordSnapshot,
  direction: 'WORD_TO_MEANING' | 'MEANING_TO_WORD',
  languages = sw,
) => typed.generate({ word: w, direction, bank: [], languages })!;

const answerWith = (stored: StoredQuestion, text: unknown, languages = sw) =>
  typed.mark({ stored, answer: { text }, languages })[0];

describe('typed answer: building a question', () => {
  it("asks for the meaning of a word, to be answered in the learner's own language", () => {
    expect(build(word('asante', 'thank you'), 'WORD_TO_MEANING')).toMatchObject(
      {
        direction: 'WORD_TO_MEANING',
        wordIds: ['id-asante'],
        data: {
          prompt: 'asante',
          expected: 'thank you',
          answerLanguageCode: 'en',
        },
      },
    );
  });

  it('asks for the word given its meaning, to be answered in the language being learned', () => {
    expect(build(word('asante', 'thank you'), 'MEANING_TO_WORD')).toMatchObject(
      {
        data: {
          prompt: 'thank you',
          expected: 'asante',
          answerLanguageCode: 'sw',
        },
      },
    );
  });

  it('keeps the example for feedback', () => {
    expect(
      build(word('asante', 'thank you'), 'MEANING_TO_WORD').data,
    ).toMatchObject({
      exampleSentence: 'asante sana.',
      exampleTranslation: 'thank you, very much.',
    });
  });
});

describe('typed answer: what the screen is shown', () => {
  it('never includes the expected answer', () => {
    const view = typed.toClientView(
      build(word('asante', 'thank you'), 'MEANING_TO_WORD'),
    );
    expect(JSON.stringify(view)).not.toContain('asante');
    expect(view).toEqual({
      direction: 'MEANING_TO_WORD',
      prompt: 'thank you',
      answerLanguageCode: 'sw',
      requiredScript: null,
    });
  });

  it('says which script an answer must be in, when a language requires one', () => {
    const view = typed.toClientView(
      build(word('مطبخ', 'kitchen'), 'MEANING_TO_WORD', ar),
    );
    expect(view).toMatchObject({
      answerLanguageCode: 'ar',
      requiredScript: 'Arabic script',
    });
  });

  it("asks for no particular script when answering in the learner's own language", () => {
    const view = typed.toClientView(
      build(word('مطبخ', 'kitchen'), 'WORD_TO_MEANING', ar),
    ) as { requiredScript: string | null };
    expect(view.requiredScript).toBeNull();
  });
});

describe('typed answer: marking', () => {
  const asante = build(word('asante', 'thank you'), 'MEANING_TO_WORD');

  it('accepts the right answer whatever its case or punctuation', () => {
    expect(answerWith(asante, 'asante')).toMatchObject({
      verdict: 'CORRECT',
      outcome: 1,
      vocabularyItemId: 'id-asante',
      userAnswer: 'asante',
      expectedAnswer: 'asante',
    });
    expect(answerWith(asante, '  ASANTE! ').verdict).toBe('CORRECT');
  });

  it('accepts any of several alternatives', () => {
    const hello = build(word('habari', 'Hi / Hello'), 'WORD_TO_MEANING');
    expect(answerWith(hello, 'hello', sw).verdict).toBe('CORRECT');
    expect(answerWith(hello, 'HI').verdict).toBe('CORRECT');
  });

  it('gives half credit for a small slip in a longer answer', () => {
    const long = build(
      word('Ninafuraha kukutana na wewe', 'Nice to meet you'),
      'MEANING_TO_WORD',
    );
    expect(answerWith(long, 'Ninafuraha kukutana nawewe')).toMatchObject({
      verdict: 'NEAR_MISS',
      outcome: 0.5,
      nearMissReason: 'TYPO',
    });
  });

  it('counts a wrong answer wrong', () => {
    expect(answerWith(asante, 'kwaheri')).toMatchObject({
      verdict: 'INCORRECT',
      outcome: 0,
    });
  });

  it('counts a blank answer wrong', () => {
    expect(answerWith(asante, '   ').verdict).toBe('INCORRECT');
  });

  it('does not forgive a different short word', () => {
    const tree = build(word('mti', 'tree'), 'WORD_TO_MEANING');
    expect(answerWith(tree, 'free').verdict).toBe('INCORRECT');
  });
});

describe('typed answer: Arabic must be answered in Arabic script', () => {
  const kitchen = build(word('مطبخ', 'kitchen'), 'MEANING_TO_WORD', ar);
  const mark = (text: string) => answerWith(kitchen, text, ar);

  it('accepts the Arabic with or without vowel marks', () => {
    expect(mark('مطبخ').verdict).toBe('CORRECT');
    expect(mark('مَطْبَخ').verdict).toBe('CORRECT');
  });

  it('rejects a pronunciation guide typed in Latin letters', () => {
    expect(mark('matbakh')).toMatchObject({
      verdict: 'WRONG_SCRIPT',
      outcome: 0,
    });
  });

  it('marks wrong Arabic as wrong, not as the wrong script', () => {
    expect(mark('بيت').verdict).toBe('INCORRECT');
  });

  it('does not require Arabic script when the answer is in English', () => {
    const meaning = build(word('مطبخ', 'kitchen'), 'WORD_TO_MEANING', ar);
    expect(answerWith(meaning, 'Kitchen', ar).verdict).toBe('CORRECT');
  });
});

describe('typed answer: bad requests', () => {
  const stored = build(word('asante', 'thank you'), 'MEANING_TO_WORD');
  const mark = (answer: unknown) => () =>
    typed.mark({ stored, answer, languages: sw });

  it('rejects an answer without text', () => {
    expect(mark({})).toThrow(BadRequestException);
    expect(mark({ text: 5 })).toThrow(BadRequestException);
    expect(mark({ text: null })).toThrow(BadRequestException);
    expect(mark('asante')).toThrow(BadRequestException);
    expect(mark(null)).toThrow(BadRequestException);
  });

  it('rejects an absurdly long answer', () => {
    expect(mark({ text: 'a'.repeat(201) })).toThrow(BadRequestException);
    expect(mark({ text: 'a'.repeat(200) })).not.toThrow();
  });
});

describe('typed answer: feedback', () => {
  it('gives the stored term, as written, with its example', () => {
    expect(
      typed.feedback(
        build(word('habari', 'Hi / Hello (formal)'), 'WORD_TO_MEANING'),
      ),
    ).toEqual({
      correctAnswer: 'Hi / Hello (formal)',
      exampleSentence: 'habari sana.',
      exampleTranslation: 'Hi / Hello (formal), very much.',
    });
  });
});
