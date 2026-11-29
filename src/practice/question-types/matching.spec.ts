import { BadRequestException } from '@nestjs/common';
import { matchingQuestionType as matching } from './matching';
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

function word(targetTerm: string, nativeTerm: string): WordSnapshot {
  return {
    id: `id-${targetTerm}`,
    targetTerm,
    nativeTerm,
    transliteration: null,
    exampleSentence: null,
    exampleTranslation: null,
    partOfSpeech: 'NOUN',
    categoryIds: [],
  };
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What a matching question stores, so the tests can look inside it.
interface MatchingData {
  left: string[];
  right: string[];
  partner: number[];
}

const asante = word('asante', 'thank you');
const habari = word('habari', 'hello');
const kwaheri = word('kwaheri', 'goodbye');
const karibu = word('karibu', 'welcome');
const pole = word('pole', 'sorry');
const maji = word('maji', 'water');

const build = (
  lead: WordSnapshot,
  pool: WordSnapshot[],
  direction: 'WORD_TO_MEANING' | 'MEANING_TO_WORD' = 'WORD_TO_MEANING',
  languages = sw,
  random = seeded(1),
  bank: WordSnapshot[] = [],
) =>
  matching.generate({
    word: lead,
    direction,
    languages,
    pool,
    bank,
    random,
  }) as StoredQuestion<MatchingData> | null;

describe('matching: building a question', () => {
  it('groups the word with up to three others from the pool', () => {
    const q = build(asante, [habari, kwaheri, karibu, pole, maji])!;
    expect(q.wordIds).toHaveLength(4);
    expect(q.wordIds[0]).toBe(asante.id);
    expect(q.data.left).toHaveLength(4);
    expect(q.data.right).toHaveLength(4);
  });

  it('lists the words in the same order on the left as in wordIds', () => {
    const q = build(asante, [habari, kwaheri, karibu])!;
    const all = [asante, habari, kwaheri, karibu];
    expect(
      q.wordIds.map((id) => all.find((w) => w.id === id)!.targetTerm),
    ).toEqual(q.data.left);
  });

  it('asks from the word when going word to meaning, and from the meaning the other way', () => {
    const forward = build(asante, [habari, kwaheri])!;
    expect(forward.data.left[0]).toBe('asante');
    expect(forward.data.right.sort()).toEqual([
      'goodbye',
      'hello',
      'thank you',
    ]);
    const backward = build(asante, [habari, kwaheri], 'MEANING_TO_WORD')!;
    expect(backward.data.left[0]).toBe('thank you');
    expect(backward.data.right.sort()).toEqual(['asante', 'habari', 'kwaheri']);
  });

  it('shuffles the right side but keeps track of each partner', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const q = build(
        asante,
        [habari, kwaheri, karibu],
        'WORD_TO_MEANING',
        sw,
        seeded(seed),
      )!;
      const meaning = new Map([
        ['asante', 'thank you'],
        ['habari', 'hello'],
        ['kwaheri', 'goodbye'],
        ['karibu', 'welcome'],
      ]);
      q.data.left.forEach((item, index) => {
        expect(q.data.right[q.data.partner[index]]).toBe(meaning.get(item));
      });
    }
  });

  it('puts the right side in different orders', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      orders.add(
        build(
          asante,
          [habari, kwaheri, karibu],
          'WORD_TO_MEANING',
          sw,
          seeded(seed),
        )!.data.right.join(),
      );
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it('uses only words from the pool, never from the wider bank', () => {
    const q = build(
      asante,
      [habari, kwaheri],
      'WORD_TO_MEANING',
      sw,
      seeded(1),
      [asante, habari, kwaheri, karibu, pole, maji],
    )!;
    expect(q.wordIds.sort()).toEqual([asante.id, habari.id, kwaheri.id].sort());
  });

  it('does not change the pool it is given', () => {
    const pool = [habari, kwaheri, karibu];
    build(asante, pool);
    expect(pool.map((w) => w.targetTerm)).toEqual([
      'habari',
      'kwaheri',
      'karibu',
    ]);
  });

  it('works with Arabic', () => {
    const q = build(
      word('مطبخ', 'kitchen'),
      [word('بيت', 'house'), word('كتاب', 'book')],
      'MEANING_TO_WORD',
      ar,
    )!;
    expect(q.data.right.sort()).toEqual(['بيت', 'كتاب', 'مطبخ'].sort());
  });
});

describe('matching: small pools', () => {
  it('makes three pairs when there are two other words', () => {
    expect(build(asante, [habari, kwaheri])!.wordIds).toHaveLength(3);
  });

  it('cannot make a question from fewer than three words', () => {
    expect(build(asante, [habari])).toBeNull();
    expect(build(asante, [])).toBeNull();
  });
});

describe('matching: words that could be confused are never grouped', () => {
  it('leaves out a word with the same meaning', () => {
    const jambo = word('jambo', 'hello');
    const q = build(habari, [jambo, asante, kwaheri])!;
    expect(q.wordIds).not.toContain(jambo.id);
    expect(q.wordIds).toHaveLength(3);
  });

  it('leaves out a meaning that overlaps through a slash or a bracketed note', () => {
    const shikamoo = word('shikamoo', 'Hi / Hello (formal)');
    const q = build(habari, [shikamoo, asante, kwaheri])!;
    expect(q.wordIds).not.toContain(shikamoo.id);
  });

  it('includes only one of two words that mean the same thing', () => {
    const q = build(asante, [habari, word('jambo', 'hello'), kwaheri, karibu])!;
    expect(q.data.right.filter((m) => m === 'hello')).toHaveLength(1);
  });

  it('also keeps the other side unambiguous', () => {
    // Going meaning to word, two words with the same Swahili would both fit.
    const twin = { ...word('asante', 'cheers'), id: 'id-twin' };
    const q = build(asante, [twin, habari, kwaheri], 'MEANING_TO_WORD')!;
    expect(q.data.right.filter((w) => w === 'asante')).toHaveLength(1);
    expect(q.wordIds).not.toContain(twin.id);
  });

  it('leaves out a word with the same item on the left too (going word to meaning)', () => {
    // Two words written the same would be two identical left items.
    const twin = { ...word('asante', 'cheers'), id: 'id-twin' };
    const q = build(asante, [twin, habari, kwaheri], 'WORD_TO_MEANING')!;
    expect(q.data.left.filter((w) => w === 'asante')).toHaveLength(1);
    expect(q.wordIds).not.toContain(twin.id);
  });

  it('leaves out a word with the same item on the left (going meaning to word)', () => {
    // Two words that mean "hello" would be two identical left items.
    const jambo = word('jambo', 'hello');
    const q = build(habari, [jambo, asante, kwaheri], 'MEANING_TO_WORD')!;
    expect(q.data.left.filter((m) => m === 'hello')).toHaveLength(1);
    expect(q.wordIds).not.toContain(jambo.id);
  });

  it('cannot make a question when every other word would be confusable', () => {
    expect(
      build(habari, [word('jambo', 'hello'), word('salama', 'Hello!')]),
    ).toBeNull();
  });

  it("applies the language's rules, so Arabic vowel marks do not make words different", () => {
    const q = build(
      word('مطبخ', 'kitchen'),
      [
        word('مَطْبَخ', 'cooking area'),
        word('بيت', 'house'),
        word('كتاب', 'book'),
      ],
      'MEANING_TO_WORD',
      ar,
    )!;
    // The vowelled spelling is the same word as the lead's, so it is left out.
    expect(q.wordIds).toHaveLength(3);
    expect(
      q.data.right.filter((w) => w.replace(/[ً-ٟ]/g, '') === 'مطبخ'),
    ).toHaveLength(1);
  });
});

describe('matching: what the screen is shown', () => {
  it('shows the items and nothing about which goes with which', () => {
    const q = build(asante, [habari, kwaheri, karibu])!;
    const view = matching.toClientView(q);
    expect(view).toEqual({
      direction: 'WORD_TO_MEANING',
      left: q.data.left,
      right: q.data.right,
    });
    expect(JSON.stringify(view)).not.toContain('partner');
  });
});

describe('matching: marking', () => {
  const q = build(asante, [habari, kwaheri, karibu])!;
  const right = q.data.partner; // the correct match for each left item
  const mark = (matches: unknown) =>
    matching.mark({ stored: q, answer: { matches }, languages: sw });

  it('marks every pair right when they are all right', () => {
    const marks = mark(right);
    expect(marks.map((m) => m.verdict)).toEqual([
      'CORRECT',
      'CORRECT',
      'CORRECT',
      'CORRECT',
    ]);
    expect(marks.map((m) => m.vocabularyItemId)).toEqual(q.wordIds);
    expect(marks.every((m) => m.outcome === 1)).toBe(true);
  });

  it('marks each pair on its own: swapping two leaves the other two right', () => {
    const swapped = [...right];
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(mark(swapped).map((m) => m.verdict)).toEqual([
      'INCORRECT',
      'INCORRECT',
      'CORRECT',
      'CORRECT',
    ]);
  });

  it('counts an unmatched item as wrong, with no answer given', () => {
    const marks = mark([-1, right[1], right[2], right[3]]);
    expect(marks[0]).toMatchObject({
      verdict: 'INCORRECT',
      outcome: 0,
      userAnswer: '',
    });
    expect(marks[1].verdict).toBe('CORRECT');
  });

  it('records what was chosen and what was right', () => {
    const swapped = [...right];
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    const first = mark(swapped)[0];
    expect(first.userAnswer).toBe(q.data.right[swapped[0]]);
    expect(first.expectedAnswer).toBe(q.data.right[right[0]]);
  });

  it('gives no partial credit within a pair', () => {
    expect(
      mark(
        [...right].reverse().map((_, i, all) => all[(i + 1) % all.length]),
      ).every((m) => m.outcome === 0 || m.outcome === 1),
    ).toBe(true);
  });

  it('rejects a bad answer', () => {
    expect(() => mark([0, 1])).toThrow(BadRequestException); // wrong length
    expect(() => mark('0123')).toThrow(BadRequestException);
    expect(() => mark([0, 1, 2, 4])).toThrow(BadRequestException); // out of range
    expect(() => mark([0, 1, 2, -2])).toThrow(BadRequestException);
    expect(() => mark([0, 1, 2, 1.5])).toThrow(BadRequestException);
    expect(() => mark([0, 1, 2, '3'])).toThrow(BadRequestException);
    expect(() => mark([0, 1, 2, 2])).toThrow(BadRequestException); // one item used twice
    expect(() =>
      matching.mark({ stored: q, answer: null, languages: sw }),
    ).toThrow(BadRequestException);
    expect(() =>
      matching.mark({ stored: q, answer: {}, languages: sw }),
    ).toThrow(BadRequestException);
  });

  it('allows several unmatched items', () => {
    expect(mark([-1, -1, -1, -1]).every((m) => m.verdict === 'INCORRECT')).toBe(
      true,
    );
  });
});

describe('matching: feedback', () => {
  it('lists every right pair, in the order of the marks', () => {
    const q = build(asante, [habari, kwaheri])!;
    const feedback = matching.feedback(q);
    expect(feedback.pairs).toEqual([
      { left: 'asante', right: 'thank you' },
      ...q.data.left.slice(1).map((left) => ({
        left,
        right: left === 'habari' ? 'hello' : 'goodbye',
      })),
    ]);
    expect(feedback.correctAnswer).toContain('asante = thank you');
    expect(feedback.exampleSentence).toBeNull();
  });
});
