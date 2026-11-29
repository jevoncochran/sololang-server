import { normalizeCategoryName } from './category-name';

const DEFAULT_CATEGORY_KEYS = [
  'FOOD',
  'CLOTHING',
  'GEOGRAPHY',
  'ANIMALS',
  'COLORS',
  'COMMUNICATION',
  'TRAVEL',
  'WORK',
  'FAMILY',
] as const;

const DEFAULT_CATEGORY_TRANSLATIONS: Record<
  string,
  Record<(typeof DEFAULT_CATEGORY_KEYS)[number], string>
> = {
  en: {
    FOOD: 'Food',
    CLOTHING: 'Clothing',
    GEOGRAPHY: 'Geography',
    ANIMALS: 'Animals',
    COLORS: 'Colors',
    COMMUNICATION: 'Communication',
    TRAVEL: 'Travel',
    WORK: 'Work',
    FAMILY: 'Family',
  },
  ar: {
    FOOD: 'الطعام',
    CLOTHING: 'الملابس',
    GEOGRAPHY: 'الجغرافيا',
    ANIMALS: 'الحيوانات',
    COLORS: 'الألوان',
    COMMUNICATION: 'التواصل',
    TRAVEL: 'السفر',
    WORK: 'العمل',
    FAMILY: 'العائلة',
  },
};

export function getDefaultCategoryNames(nativeLanguageCode: string): string[] {
  const translations =
    DEFAULT_CATEGORY_TRANSLATIONS[nativeLanguageCode] ??
    DEFAULT_CATEGORY_TRANSLATIONS.en;
  return DEFAULT_CATEGORY_KEYS.map((key) =>
    normalizeCategoryName(translations[key]),
  );
}
