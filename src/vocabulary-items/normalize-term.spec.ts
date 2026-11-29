import { normalizeTerm } from './normalize-term';

describe('normalizeTerm', () => {
  it('ignores Arabic vowel marks', () => {
    expect(normalizeTerm('وَادِي')).toBe(normalizeTerm('وادي'));
  });

  it('treats the alef forms as one letter', () => {
    expect(normalizeTerm('أَرْض')).toBe(normalizeTerm('ارض'));
    expect(normalizeTerm('إسلام')).toBe(normalizeTerm('اسلام'));
  });

  it('treats Persian look-alike letters as their Arabic equivalents', () => {
    expect(normalizeTerm('کتاب')).toBe(normalizeTerm('كتاب'));
    expect(normalizeTerm('مستشفی')).toBe(normalizeTerm('مستشفى'));
  });

  it('ignores tatweel', () => {
    expect(normalizeTerm('بـحـر')).toBe(normalizeTerm('بحر'));
  });

  it('folds case and spacing for Latin-script terms', () => {
    expect(normalizeTerm('  Habari   ya  Jioni ')).toBe('habari ya jioni');
  });

  it('keeps different words different', () => {
    expect(normalizeTerm('جسر')).not.toBe(normalizeTerm('جسور'));
    expect(normalizeTerm('تمساح')).not.toBe(normalizeTerm('تماسيح'));
  });

  it('returns an empty string for blank input', () => {
    expect(normalizeTerm('   ')).toBe('');
  });
});
