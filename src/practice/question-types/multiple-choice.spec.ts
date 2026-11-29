import { BadRequestException } from '@nestjs/common';
import { multipleChoiceQuestionType as mc } from './multiple-choice';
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

let counter = 0;
function word(
  targetTerm: string,
  nativeTerm: string,
  overrides: Partial<WordSnapshot> = {},
): WordSnapshot {
  counter += 1;
  return {
    id: `w${counter}-${targetTerm}`,
    targetTerm,
    nativeTerm,
    transliteration: null,
    exampleSentence: `${targetTerm} sana.`,
    exampleTranslation: `${nativeTerm}, very much.`,
    partOfSpeech: 'NOUN',
    categoryIds: [],
    ...overrides,
  };
}

// A small repeatable random number generator.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const habari = word('habari', 'hello');
const bank = [
  habari,
  word('asante', 'thank you'),
  word('kwaheri', 'goodbye'),
  word('karibu', 'welcome'),
  word('pole', 'sorry'),
  word('maji', 'water'),
];

// What a multiple-choice question stores, so the tests can look inside it.
interface McData {
  prompt: string;
  options: string[];
  correctIndex: number;
  exampleSentence: string | null;
  exampleTranslation: string | null;
}

const build = (
  w: WordSnapshot,
  direction: 'WORD_TO_MEANING' | 'MEANING_TO_WORD',
  pool = bank,
  languages = sw,
  random = seeded(1),
) =>
  mc.generate({
    word: w,
    direction,
    bank: pool,
    languages,
    random,
  }) as StoredQuestion<McData> | null;

describe('multiple choice: building a question', () => {
  it('asks for the meaning of a word, with meanings as options', () => {
    const q = build(habari, 'WORD_TO_MEANING')!;
    expect(q.data.prompt).toBe('habari');
    expect(q.data.options).toHaveLength(4);
    expect(q.data.options[q.data.correctIndex]).toBe('hello');
    expect(q.wordIds).toEqual([habari.id]);
  });

  it('asks for the word given a meaning, with words as options', () => {
    const q = build(habari, 'MEANING_TO_WORD')!;
    expect(q.data.prompt).toBe('hello');
    expect(q.data.options[q.data.correctIndex]).toBe('habari');
    expect(
      q.data.options.every((o) => bank.some((w) => w.targetTerm === o)),
    ).toBe(true);
  });

  it('never repeats an option, and always includes the right one once', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const q = build(habari, 'WORD_TO_MEANING', bank, sw, seeded(seed))!;
      expect(new Set(q.data.options).size).toBe(q.data.options.length);
      expect(q.data.options.filter((o) => o === 'hello')).toHaveLength(1);
    }
  });

  it('puts the right answer in different places', () => {
    const positions = new Set<number>();
    for (let seed = 1; seed <= 40; seed++) {
      positions.add(
        build(habari, 'WORD_TO_MEANING', bank, sw, seeded(seed))!.data
          .correctIndex,
      );
    }
    expect(positions.size).toBeGreaterThan(1);
  });

  it('keeps the example sentence for feedback', () => {
    expect(build(habari, 'WORD_TO_MEANING')!.data).toMatchObject({
      exampleSentence: 'habari sana.',
      exampleTranslation: 'hello, very much.',
    });
  });
});

describe('multiple choice: small banks', () => {
  it('gives fewer options when there are not enough other words', () => {
    const two = [habari, word('asante', 'thank you')];
    expect(build(habari, 'WORD_TO_MEANING', two)!.data.options).toHaveLength(2);
    const three = [habari, word('asante', 'thank you'), word('pole', 'sorry')];
    expect(build(habari, 'WORD_TO_MEANING', three)!.data.options).toHaveLength(
      3,
    );
  });

  it('cannot build a question when there is nothing to choose between', () => {
    expect(build(habari, 'WORD_TO_MEANING', [habari])).toBeNull();
    expect(build(habari, 'WORD_TO_MEANING', [])).toBeNull();
  });
});

describe('multiple choice: options that would also be right are left out', () => {
  it('leaves out a word with the same meaning', () => {
    const jambo = word('jambo', 'hello');
    const pool = [habari, jambo, word('asante', 'thank you')];
    // Asked "habari", "hello" is right, so the other word meaning "hello" can't be an option.
    const q = build(habari, 'WORD_TO_MEANING', pool)!;
    expect(q.data.options.sort()).toEqual(['hello', 'thank you']);
    // Asked "hello", both habari and jambo are right, so jambo can't be a wrong option.
    const reverse = build(habari, 'MEANING_TO_WORD', pool)!;
    expect(reverse.data.options).not.toContain('jambo');
  });

  it('leaves out a meaning that overlaps through a slash or a note in brackets', () => {
    const shikamoo = word('shikamoo', 'Hi / Hello (formal)');
    const pool = [habari, shikamoo, word('asante', 'thank you')];
    const q = build(habari, 'WORD_TO_MEANING', pool)!;
    expect(q.data.options).not.toContain('Hi / Hello (formal)');
  });

  it('leaves out an option that reads the same as another', () => {
    const pool = [
      habari,
      word('asante', 'thank you'),
      word('shukrani', 'Thank you'),
      word('pole', 'sorry'),
    ];
    const q = build(habari, 'WORD_TO_MEANING', pool)!;
    const lowered = q.data.options.map((o) => o.toLowerCase());
    expect(new Set(lowered).size).toBe(lowered.length);
  });

  it('cannot build a question when every other word would also be right', () => {
    const pool = [habari, word('jambo', 'hello'), word('salama', 'Hello!')];
    expect(build(habari, 'WORD_TO_MEANING', pool)).toBeNull();
  });

  it("applies the answer language's rules, so Arabic vowel marks do not make options different", () => {
    const kitchen = word('مطبخ', 'kitchen');
    const pool = [
      kitchen,
      word('مَطْبَخ', 'cooking area'),
      word('بيت', 'house'),
    ];
    const q = build(kitchen, 'MEANING_TO_WORD', pool, ar)!;
    // The vowelled spelling is the same word as the right answer, so it is not a wrong option.
    expect(q.data.options.sort()).toEqual(['بيت', 'مطبخ'].sort());
  });
});

describe('multiple choice: choosing similar options', () => {
  const target = word('simba', 'lion', {
    partOfSpeech: 'NOUN',
    categoryIds: ['animals'],
  });
  const sameCategory = word('tembo', 'elephant', {
    partOfSpeech: 'NOUN',
    categoryIds: ['animals'],
  });
  const samePartOfSpeech = word('meza', 'table', {
    partOfSpeech: 'NOUN',
    categoryIds: ['house'],
  });
  const unrelated = [
    word('kula', 'to eat', { partOfSpeech: 'VERB' }),
    word('kunywa', 'to drink', { partOfSpeech: 'VERB' }),
    word('haraka', 'quickly', { partOfSpeech: 'ADVERB' }),
    word('nzuri', 'good', { partOfSpeech: 'ADJECTIVE' }),
  ];

  it('prefers words in the same category and part of speech', () => {
    const pool = [target, sameCategory, samePartOfSpeech, ...unrelated];
    for (let seed = 1; seed <= 20; seed++) {
      const q = build(target, 'WORD_TO_MEANING', pool, sw, seeded(seed))!;
      expect(q.data.options).toContain('elephant');
      expect(q.data.options).toContain('table');
    }
  });

  it('falls back to any other word when nothing is similar', () => {
    const q = build(target, 'WORD_TO_MEANING', [target, ...unrelated])!;
    expect(q.data.options).toHaveLength(4);
  });

  it('varies the wrong options among equally similar words', () => {
    const pool = [target, ...unrelated];
    const seen = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      build(
        target,
        'WORD_TO_MEANING',
        pool,
        sw,
        seeded(seed),
      )!.data.options.forEach((o) => seen.add(o));
    }
    expect(seen.size).toBeGreaterThan(4);
  });
});

describe('multiple choice: showing and marking', () => {
  const q = build(habari, 'WORD_TO_MEANING')!;
  const right = q.data.correctIndex;
  const wrong = right === 0 ? 1 : 0;

  it('does not send the right answer to the screen', () => {
    const view = mc.toClientView(q) as Record<string, unknown>;
    expect(view).toEqual({
      direction: 'WORD_TO_MEANING',
      prompt: 'habari',
      options: q.data.options,
    });
    expect(JSON.stringify(view)).not.toContain('correctIndex');
  });

  it('marks the right option correct', () => {
    expect(
      mc.mark({ stored: q, answer: { optionIndex: right }, languages: sw })[0],
    ).toMatchObject({
      verdict: 'CORRECT',
      outcome: 1,
      vocabularyItemId: habari.id,
      userAnswer: 'hello',
      expectedAnswer: 'hello',
    });
  });

  it('marks any other option wrong, with no partial credit', () => {
    expect(
      mc.mark({ stored: q, answer: { optionIndex: wrong }, languages: sw })[0],
    ).toMatchObject({
      verdict: 'INCORRECT',
      outcome: 0,
      userAnswer: q.data.options[wrong],
      expectedAnswer: 'hello',
    });
  });

  it('rejects an answer that is not a valid option', () => {
    const mark = (answer: unknown) => () =>
      mc.mark({ stored: q, answer, languages: sw });
    expect(mark({ optionIndex: -1 })).toThrow(BadRequestException);
    expect(mark({ optionIndex: 4 })).toThrow(BadRequestException);
    expect(mark({ optionIndex: 1.5 })).toThrow(BadRequestException);
    expect(mark({ optionIndex: '1' })).toThrow(BadRequestException);
    expect(mark({})).toThrow(BadRequestException);
    expect(mark(null)).toThrow(BadRequestException);
    expect(mark([1])).toThrow(BadRequestException);
  });

  it('gives the right answer and the example as feedback', () => {
    expect(mc.feedback(q)).toEqual({
      correctAnswer: 'hello',
      exampleSentence: 'habari sana.',
      exampleTranslation: 'hello, very much.',
    });
  });
});
