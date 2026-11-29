import {
  AttemptRecord,
  mistakeTypeFor,
  retryGap,
  shuffled,
  summarize,
} from './session-plan';

describe('shuffled', () => {
  it('keeps every item and leaves the original alone', () => {
    const items = [1, 2, 3, 4, 5];
    expect(shuffled(items).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(items).toEqual([1, 2, 3, 4, 5]);
  });

  it('gives the same order for the same random numbers', () => {
    const steady = () => 0.3;
    expect(shuffled([1, 2, 3, 4, 5], steady)).toEqual(
      shuffled([1, 2, 3, 4, 5], steady),
    );
  });
});

describe('retryGap', () => {
  it('does not retry when nothing is left to come between', () => {
    expect(retryGap(0)).toBeNull();
  });

  it('puts the retry after the last question when few remain', () => {
    expect(retryGap(1)).toBe(1);
    expect(retryGap(2)).toBe(2);
  });

  it('puts the retry three questions on when there is room', () => {
    expect(retryGap(3)).toBe(3);
    expect(retryGap(10)).toBe(3);
  });

  it('never puts the retry straight after the missed question', () => {
    for (let remaining = 1; remaining <= 20; remaining++) {
      expect(retryGap(remaining)!).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('mistakeTypeFor', () => {
  it('names the kind of mistake for the record', () => {
    expect(mistakeTypeFor('INCORRECT')).toBe('VOCABULARY_RECALL');
    expect(mistakeTypeFor('NEAR_MISS')).toBe('SPELLING');
    expect(mistakeTypeFor('WRONG_SCRIPT')).toBe('OTHER');
  });

  it('has no mistake for a right answer or a skipped question', () => {
    expect(mistakeTypeFor('CORRECT')).toBeNull();
    expect(mistakeTypeFor('SKIPPED')).toBeNull();
  });
});

const attempt = (overrides: Partial<AttemptRecord>): AttemptRecord => ({
  vocabularyItemId: 'a',
  targetTerm: 'asante',
  nativeTerm: 'thank you',
  verdict: 'CORRECT',
  proficiencyBefore: 0,
  proficiencyAfter: 0.12,
  bandBefore: 'RED',
  bandAfter: 'RED',
  ...overrides,
});

describe('summarize', () => {
  it('counts each kind of result', () => {
    const summary = summarize(
      [
        attempt({ vocabularyItemId: 'a', verdict: 'CORRECT' }),
        attempt({ vocabularyItemId: 'b', verdict: 'NEAR_MISS' }),
        attempt({ vocabularyItemId: 'c', verdict: 'INCORRECT' }),
        attempt({ vocabularyItemId: 'd', verdict: 'WRONG_SCRIPT' }),
        attempt({ vocabularyItemId: 'e', verdict: 'SKIPPED' }),
      ],
      8,
    );
    expect(summary).toMatchObject({
      totalQuestions: 8,
      answered: 5,
      correct: 1,
      nearMisses: 1,
      incorrect: 2,
      skipped: 1,
    });
  });

  it('reports a word that moved up a color', () => {
    const summary = summarize(
      [
        attempt({
          proficiencyBefore: 0.35,
          proficiencyAfter: 0.545,
          bandBefore: 'RED',
          bandAfter: 'YELLOW',
        }),
      ],
      1,
    );
    expect(summary.words).toEqual([
      expect.objectContaining({ vocabularyItemId: 'a', moved: 'UP' }),
    ]);
  });

  it('reports a word that moved down a color', () => {
    const summary = summarize(
      [attempt({ bandBefore: 'GREEN', bandAfter: 'YELLOW' })],
      1,
    );
    expect(summary.words[0].moved).toBe('DOWN');
  });

  it('reports a word that stayed in its color', () => {
    expect(summarize([attempt({})], 1).words[0].moved).toBe('SAME');
  });

  it('reports a word asked twice once, from its first start to its last finish', () => {
    const summary = summarize(
      [
        attempt({
          verdict: 'INCORRECT',
          proficiencyBefore: 0.5,
          proficiencyAfter: 0.3,
          bandBefore: 'YELLOW',
          bandAfter: 'RED',
        }),
        attempt({
          vocabularyItemId: 'b',
          verdict: 'CORRECT',
        }),
        attempt({
          verdict: 'CORRECT',
          proficiencyBefore: 0.3,
          proficiencyAfter: 0.48,
          bandBefore: 'RED',
          bandAfter: 'YELLOW',
        }),
      ],
      3,
    );
    expect(summary.answered).toBe(3);
    expect(summary.words).toHaveLength(2);
    expect(summary.words.find((w) => w.vocabularyItemId === 'a')).toMatchObject(
      {
        proficiencyBefore: 0.5,
        proficiencyAfter: 0.48,
        bandBefore: 'YELLOW',
        bandAfter: 'YELLOW',
        moved: 'SAME',
      },
    );
  });

  it('copes with a session where nothing was answered', () => {
    expect(summarize([], 10)).toEqual({
      totalQuestions: 10,
      answered: 0,
      correct: 0,
      nearMisses: 0,
      incorrect: 0,
      skipped: 0,
      words: [],
    });
  });
});
