import { BadRequestException } from '@nestjs/common';
import { pickDirection } from './question-direction';
import {
  buildWordFilter,
  MAX_PRIORITY,
  NEW_WORD_PRIORITY,
  NOT_RECENTLY_REVIEWED_DAYS,
  RECENTLY_ADDED_DAYS,
  reviewIntervalDays,
  reviewPriority,
  selectWords,
  WordCandidate,
} from './word-selection';

const ENROLLMENT = 'enrollment-1';
const NOW = new Date('2026-11-28T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

// A small repeatable random number generator, so the draws in these tests are the same each run.
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const word = (
  id: string,
  proficiency: number,
  lastPracticedAt: Date | null = null,
): WordCandidate => ({ id, proficiency, lastPracticedAt });

describe('buildWordFilter', () => {
  const filter = (request: Parameters<typeof buildWordFilter>[1]) =>
    buildWordFilter(ENROLLMENT, request, NOW);

  it("always limits to the learner's language enrollment", () => {
    expect(filter({ requestType: 'ALL' })).toEqual({
      languageEnrollmentId: ENROLLMENT,
    });
  });

  it('filters by color', () => {
    expect(filter({ requestType: 'RED' })).toMatchObject({
      proficiency: { lt: 0.4 },
    });
    expect(filter({ requestType: 'YELLOW' })).toMatchObject({
      proficiency: { gte: 0.4, lt: 0.75 },
    });
    expect(filter({ requestType: 'GREEN' })).toMatchObject({
      proficiency: { gte: 0.75 },
    });
  });

  it('combines colors', () => {
    expect(filter({ requestType: 'GREEN_AND_YELLOW' })).toMatchObject({
      proficiency: { gte: 0.4 },
    });
    expect(filter({ requestType: 'YELLOW_AND_RED' })).toMatchObject({
      proficiency: { lt: 0.75 },
    });
  });

  it('filters by category and part of speech', () => {
    expect(
      filter({ requestType: 'CATEGORY', categoryId: 'cat-1' }),
    ).toMatchObject({ categories: { some: { categoryId: 'cat-1' } } });
    expect(
      filter({ requestType: 'PART_OF_SPEECH', partOfSpeech: 'VERB' }),
    ).toMatchObject({ partOfSpeech: 'VERB' });
  });

  it('finds words not practiced for a week, including ones never practiced', () => {
    expect(filter({ requestType: 'NOT_RECENTLY_REVIEWED' })).toMatchObject({
      OR: [
        { lastPracticedAt: null },
        { lastPracticedAt: { lt: daysAgo(NOT_RECENTLY_REVIEWED_DAYS) } },
      ],
    });
  });

  it('finds words added in the last week', () => {
    expect(filter({ requestType: 'RECENTLY_ADDED' })).toMatchObject({
      createdAt: { gte: daysAgo(RECENTLY_ADDED_DAYS) },
    });
  });

  it('uses exactly the words picked by hand', () => {
    expect(
      filter({
        requestType: 'CUSTOM_SELECTION',
        vocabularyItemIds: ['a', 'b'],
      }),
    ).toMatchObject({ id: { in: ['a', 'b'] } });
  });

  it('asks for what is missing', () => {
    expect(() => filter({ requestType: 'CATEGORY' })).toThrow(
      BadRequestException,
    );
    expect(() => filter({ requestType: 'PART_OF_SPEECH' })).toThrow(
      BadRequestException,
    );
    expect(() => filter({ requestType: 'CUSTOM_SELECTION' })).toThrow(
      BadRequestException,
    );
    expect(() =>
      filter({ requestType: 'CUSTOM_SELECTION', vocabularyItemIds: [] }),
    ).toThrow(BadRequestException);
  });
});

const NO_JITTER = () => 0.5;

describe('reviewIntervalDays', () => {
  it('grows with proficiency, from a day to about a month', () => {
    expect(reviewIntervalDays(0)).toBeCloseTo(1);
    expect(reviewIntervalDays(0.2)).toBeCloseTo(2);
    expect(reviewIntervalDays(0.4)).toBeCloseTo(4);
    expect(reviewIntervalDays(0.6)).toBeCloseTo(8);
    expect(reviewIntervalDays(0.75)).toBeCloseTo(13.45, 1);
    expect(reviewIntervalDays(1)).toBeCloseTo(32);
  });

  it('never leaves the range for proficiency outside 0 to 1', () => {
    expect(reviewIntervalDays(-1)).toBeCloseTo(1);
    expect(reviewIntervalDays(2)).toBeCloseTo(32);
  });
});

describe('reviewPriority', () => {
  it('is 1 when a word is exactly due', () => {
    expect(reviewPriority(word('a', 0.4, daysAgo(4)), NOW)).toBeCloseTo(1);
    expect(reviewPriority(word('a', 0, daysAgo(1)), NOW)).toBeCloseTo(1);
  });

  it('is below 1 before a word is due and above 1 after', () => {
    expect(reviewPriority(word('a', 0.4, daysAgo(2)), NOW)).toBeCloseTo(0.5);
    expect(reviewPriority(word('a', 0.4, daysAgo(12)), NOW)).toBeCloseTo(3);
  });

  it('is the same for the same wait whatever the color, once measured against its interval', () => {
    // A weak word waits 2 days to be due; a strong one waits 23.
    expect(reviewPriority(word('weak', 0.2, daysAgo(2)), NOW)).toBeCloseTo(1);
    expect(reviewPriority(word('strong', 0.9, daysAgo(22.6)), NOW)).toBeCloseTo(
      1,
      1,
    );
  });

  it('puts a weak word ahead of a strong one left for the same time', () => {
    expect(reviewPriority(word('weak', 0.1, daysAgo(5)), NOW)).toBeGreaterThan(
      reviewPriority(word('strong', 0.9, daysAgo(5)), NOW),
    );
  });

  it('treats a word never practiced as urgent, but not as urgent as everything', () => {
    expect(reviewPriority(word('a', 0, null), NOW)).toBe(NEW_WORD_PRIORITY);
    expect(reviewPriority(word('b', 0.9, null), NOW)).toBe(NEW_WORD_PRIORITY);
    expect(reviewPriority(word('c', 0, daysAgo(30)), NOW)).toBeGreaterThan(
      NEW_WORD_PRIORITY,
    );
  });

  it('stops counting after a point', () => {
    expect(reviewPriority(word('a', 0, daysAgo(500)), NOW)).toBe(MAX_PRIORITY);
  });

  it('is 0 for a word practiced just now', () => {
    expect(reviewPriority(word('a', 0.5, NOW), NOW)).toBe(0);
  });

  it('does not change proficiency: time away only makes a word more overdue', () => {
    const w = word('a', 0.8, daysAgo(1));
    const before = w.proficiency;
    reviewPriority(w, new Date(NOW.getTime() + 365 * DAY));
    expect(w.proficiency).toBe(before);
    expect(
      reviewPriority(w, new Date(NOW.getTime() + 365 * DAY)),
    ).toBeGreaterThan(reviewPriority(w, NOW));
  });
});

describe('selectWords', () => {
  it('returns the most overdue words first', () => {
    const words = [
      word('fine', 0.5, daysAgo(1)),
      word('very-late', 0.2, daysAgo(20)),
      word('late', 0.5, daysAgo(16)),
      word('just-done', 0.9, daysAgo(0)),
    ];
    expect(selectWords(words, 2, NOW, NO_JITTER)).toEqual([
      'very-late',
      'late',
    ]);
  });

  it('returns the requested number of different words', () => {
    const words = Array.from({ length: 30 }, (_, i) =>
      word(`w${i}`, (i % 10) / 10, daysAgo(i)),
    );
    const picked = selectWords(words, 10, NOW, seeded(1));
    expect(picked).toHaveLength(10);
    expect(new Set(picked).size).toBe(10);
  });

  it('returns everything when the pool is smaller than the session', () => {
    const pool = [word('a', 0.1), word('b', 0.5), word('c', 0.9, daysAgo(1))];
    expect(selectWords(pool, 10, NOW, seeded(1)).sort()).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('fills up with the words closest to due when few are overdue', () => {
    const pool = [
      word('due', 0.4, daysAgo(8)),
      word('nearly', 0.4, daysAgo(3)),
      word('soon', 0.4, daysAgo(2)),
      word('far', 0.4, daysAgo(0.5)),
    ];
    expect(selectWords(pool, 3, NOW, NO_JITTER)).toEqual([
      'due',
      'nearly',
      'soon',
    ]);
  });

  it('copes with nothing to choose from or nothing asked for', () => {
    expect(selectWords([], 5, NOW, seeded(1))).toEqual([]);
    expect(selectWords([word('a', 0.5)], 0, NOW, seeded(1))).toEqual([]);
  });

  it('gives the same answer for the same random numbers', () => {
    const pool = Array.from({ length: 20 }, (_, i) =>
      word(`w${i}`, 0.5, daysAgo(4)),
    );
    expect(selectWords(pool, 5, NOW, seeded(7))).toEqual(
      selectWords(pool, 5, NOW, seeded(7)),
    );
  });

  it('mixes the order of words that are about equally due', () => {
    const pool = Array.from({ length: 12 }, (_, i) =>
      word(`w${i}`, 0.5, daysAgo(8)),
    );
    const orders = new Set<string>();
    const random = seeded(3);
    for (let i = 0; i < 20; i++) {
      orders.add(selectWords(pool, 4, NOW, random).join());
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it('never lets randomness reorder words that are clearly different', () => {
    const random = seeded(9);
    for (let i = 0; i < 500; i++) {
      const [first] = selectWords(
        [word('late', 0.4, daysAgo(12)), word('due', 0.4, daysAgo(4))],
        1,
        NOW,
        random,
      );
      expect(first).toBe('late');
    }
  });

  it('puts a new word ahead of one that is merely due, but behind one badly overdue', () => {
    const pool = [
      word('new', 0.5, null),
      word('due', 0.5, daysAgo(8)),
      word('badly-late', 0.5, daysAgo(40)),
    ];
    expect(selectWords(pool, 3, NOW, NO_JITTER)).toEqual([
      'badly-late',
      'new',
      'due',
    ]);
  });

  describe('big banks and different ways of practicing', () => {
    it('does not let a large bank of learned words crowd out the weak ones', () => {
      const weak = Array.from({ length: 10 }, (_, i) =>
        word(`red${i}`, 0.2, daysAgo(4)),
      );
      const learned = Array.from({ length: 190 }, (_, i) =>
        word(`green${i}`, 0.9, daysAgo(3)),
      );
      const picked = selectWords([...learned, ...weak], 10, NOW, seeded(11));
      expect(picked.every((id) => id.startsWith('red'))).toBe(true);
    });

    it('brings a learned word back once it is due', () => {
      const pool = [
        ...Array.from({ length: 5 }, (_, i) =>
          word(`red${i}`, 0.2, daysAgo(1)),
        ),
        word('green', 0.9, daysAgo(60)),
      ];
      expect(selectWords(pool, 3, NOW, NO_JITTER)).toContain('green');
    });

    it('treats a learner who was away for a month the same as a daily one', () => {
      // After a month away, everything is overdue, and the weak words are the most overdue.
      const later = new Date(NOW.getTime() + 30 * DAY);
      const pool = [
        word('red', 0.1, daysAgo(0)),
        word('yellow', 0.5, daysAgo(0)),
        word('green', 0.9, daysAgo(0)),
      ];
      expect(selectWords(pool, 3, later, NO_JITTER)).toEqual([
        'red',
        'yellow',
        'green',
      ]);
    });

    it('ranks only the words it is given, so a filtered pool works the same way', () => {
      // For instance one category: just two words, both fine, still returned.
      const category = [word('a', 0.9, daysAgo(1)), word('b', 0.8, daysAgo(2))];
      expect(selectWords(category, 10, NOW, seeded(2)).sort()).toEqual([
        'a',
        'b',
      ]);
      // Or only red words: the ones left longest come first.
      const reds = [
        word('r1', 0.1, daysAgo(1)),
        word('r2', 0.3, daysAgo(10)),
        word('r3', 0.2, daysAgo(4)),
      ];
      expect(selectWords(reds, 2, NOW, NO_JITTER)).toEqual(['r2', 'r3']);
    });
  });
});

describe('pickDirection', () => {
  it('respects a fixed setting', () => {
    expect(pickDirection('WORD_TO_MEANING', () => 0.99)).toBe(
      'WORD_TO_MEANING',
    );
    expect(pickDirection('MEANING_TO_WORD', () => 0.01)).toBe(
      'MEANING_TO_WORD',
    );
  });

  it('mixes both when set to both', () => {
    expect(pickDirection('BOTH', () => 0.1)).toBe('WORD_TO_MEANING');
    expect(pickDirection('BOTH', () => 0.9)).toBe('MEANING_TO_WORD');
  });

  it('is close to half and half over many questions', () => {
    const random = seeded(5);
    let toWord = 0;
    for (let i = 0; i < 1000; i++) {
      if (pickDirection('BOTH', random) === 'MEANING_TO_WORD') toWord++;
    }
    expect(toWord).toBeGreaterThan(400);
    expect(toWord).toBeLessThan(600);
  });
});
