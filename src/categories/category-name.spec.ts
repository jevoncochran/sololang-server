import { normalizeCategoryName } from './category-name';
import { getDefaultCategoryNames } from './default-categories';

describe('normalizeCategoryName', () => {
  it('lowercases', () => {
    expect(normalizeCategoryName('Basic Phrases And Greetings')).toBe(
      'basic phrases and greetings',
    );
  });

  it('trims and collapses spacing', () => {
    expect(normalizeCategoryName('  basic   phrases\tand greetings ')).toBe(
      'basic phrases and greetings',
    );
  });

  it('leaves scripts without case alone', () => {
    expect(normalizeCategoryName('التواصل')).toBe('التواصل');
  });

  it('gives the same result for the same name in different capitals', () => {
    expect(normalizeCategoryName('FOOD')).toBe(normalizeCategoryName('food'));
  });

  it('can end up empty', () => {
    expect(normalizeCategoryName('   ')).toBe('');
  });
});

describe('default categories', () => {
  it('are already lowercase, so new accounts follow the rule from the start', () => {
    for (const code of ['en', 'ar', 'sw']) {
      for (const name of getDefaultCategoryNames(code)) {
        expect(name).toBe(normalizeCategoryName(name));
      }
    }
  });
});
