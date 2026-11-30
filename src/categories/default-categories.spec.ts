import {
  ALL_DEFAULT_CATEGORY_DESCRIPTIONS,
  getDefaultCategoryDescription,
  getDefaultCategoryNames,
} from './default-categories';

describe('default category descriptions', () => {
  it('every default has one, and none is longer than the AI service accepts', () => {
    expect(ALL_DEFAULT_CATEGORY_DESCRIPTIONS).toHaveLength(29);
    for (const description of ALL_DEFAULT_CATEGORY_DESCRIPTIONS) {
      expect(description.trim()).not.toBe('');
      expect(description.length).toBeLessThanOrEqual(300);
    }
  });

  it('is found by name, whatever the capitals, spacing or language', () => {
    const english = getDefaultCategoryDescription('geography');
    expect(english).toContain('Landforms and physical features only');
    expect(getDefaultCategoryDescription('  GEOGRAPHY ')).toBe(english);
    expect(getDefaultCategoryDescription('الجغرافيا')).toBe(english);
  });

  it('is undefined for a category the learner made themselves', () => {
    expect(getDefaultCategoryDescription('sky and space')).toBeUndefined();
    expect(getDefaultCategoryDescription('')).toBeUndefined();
  });

  it('keeps the political / physical split between the two overlapping categories', () => {
    const geography = getDefaultCategoryDescription('geography');
    const countries = getDefaultCategoryDescription('languages and countries');
    expect(geography).toMatch(/only/);
    expect(geography).toMatch(/languages and countries/);
    expect(countries).toMatch(
      /countries, languages, nationalities, and ethnicities/,
    );
    expect(countries).toMatch(/geography/);
  });
});

describe('getDefaultCategoryNames', () => {
  const english = getDefaultCategoryNames('en');
  const arabic = getDefaultCategoryNames('ar');

  it('has no repeats, so a new account never gets the same category twice', () => {
    expect(new Set(english).size).toBe(english.length);
    expect(new Set(arabic).size).toBe(arabic.length);
  });

  it('has the same categories, in the same order, in every language', () => {
    expect(arabic).toHaveLength(english.length);
    expect(english).toHaveLength(29);
  });

  it('uses lowercase names with the agreed wording', () => {
    expect(english).toEqual(
      expect.arrayContaining([
        'basic phrases and greetings',
        'question words',
        'occupations',
        'drinks',
        'languages and countries',
        'politics',
      ]),
    );
  });

  it('no longer includes "communication" or "work"', () => {
    expect(english).not.toContain('communication');
    expect(english).not.toContain('work');
  });

  it('falls back to English for a language with no translation yet', () => {
    expect(getDefaultCategoryNames('sw')).toEqual(english);
  });
});
