import { normalizeCategoryName } from './category-name';

// The categories every new account starts with. They are topics, not parts of speech: the app
// tracks noun / verb / adjective separately, so there is no category like "common verbs".
// Accounts that already exist are not changed by edits here; see the backfill note in the docs.
const DEFAULT_CATEGORY_KEYS = [
  // everyday life
  'BASIC_PHRASES_AND_GREETINGS',
  'QUESTION_WORDS',
  'NUMBERS',
  'TIME_AND_DATES',
  'DAILY_ROUTINES',
  // people
  'FAMILY',
  'DESCRIBING_PEOPLE',
  'EMOTIONS_AND_FEELINGS',
  'BODY_AND_HEALTH',
  'OCCUPATIONS',
  // things around you
  'FOOD',
  'DRINKS',
  'CLOTHING',
  'HOME_AND_HOUSEHOLD',
  'COLORS',
  'SHOPPING_AND_MONEY',
  'TECHNOLOGY',
  // the world
  'WEATHER',
  'NATURE',
  'ANIMALS',
  'GEOGRAPHY',
  'LANGUAGES_AND_COUNTRIES',
  'PLACES_AND_DIRECTIONS',
  'TRAVEL',
  'TRANSPORTATION',
  // society
  'SCHOOL_AND_EDUCATION',
  'HOBBIES_AND_ENTERTAINMENT',
  'POLITICS',
  'RELIGION',
] as const;

type DefaultCategoryKey = (typeof DEFAULT_CATEGORY_KEYS)[number];

// What belongs in each category, and what does not. The AI that reads vocabulary photos is shown
// this next to the category's name, and follows it when choosing between categories that overlap
// (geography and languages and countries, food and drinks, travel and transportation, and so on).
// Written in English whatever the learner's language: the model understands it either way. Keep
// each under 300 characters, which is the most the AI service accepts.
const DEFAULT_CATEGORY_DESCRIPTIONS: Record<DefaultCategoryKey, string> = {
  BASIC_PHRASES_AND_GREETINGS:
    'Everyday set phrases: greetings, goodbyes, thanks, apologies, introductions, and polite expressions.',
  QUESTION_WORDS:
    'Words used to ask questions: who, what, where, when, why, how, which.',
  NUMBERS: 'Counting numbers, ordinals, fractions, and quantities.',
  TIME_AND_DATES:
    'Clock time, days, months, seasons, years, and words about when or how often.',
  DAILY_ROUTINES:
    'Everyday activities and habits: waking up, getting dressed, commuting, chores, going to bed.',
  FAMILY:
    'Relatives and family relationships: parents, siblings, spouse, in-laws, children.',
  DESCRIBING_PEOPLE:
    'Appearance and personality: tall, kind, funny, young, old, shy.',
  EMOTIONS_AND_FEELINGS:
    'Moods and emotional states: happy, sad, angry, afraid, tired, excited.',
  BODY_AND_HEALTH:
    'Body parts, illness, symptoms, medicine, doctors and hospitals, fitness.',
  OCCUPATIONS:
    'Jobs and professions and work-related words: doctor, teacher, salary, office, boss.',
  FOOD: 'Things to eat: dishes, ingredients, fruit, vegetables, meat, cooking, restaurants. Not drinks.',
  DRINKS: 'Things to drink: water, tea, coffee, juice, soft drinks, alcohol.',
  CLOTHING: 'Clothes, shoes, accessories, and fabrics.',
  HOME_AND_HOUSEHOLD:
    'Rooms, furniture, appliances, household objects, and chores around the home.',
  COLORS: 'Color names and shades.',
  SHOPPING_AND_MONEY:
    'Stores, buying and selling, prices, banking, currency, and payment.',
  TECHNOLOGY: 'Computers, phones, the internet, apps, and electronic devices.',
  WEATHER:
    'Weather conditions and climate: rain, wind, hot, cold, storm, temperature.',
  NATURE:
    'Plants, trees, flowers, forests, and the natural environment. Landforms go in geography, and creatures go in animals.',
  ANIMALS:
    'Animals, birds, insects, fish, and other creatures, including pets and wildlife.',
  GEOGRAPHY:
    'Landforms and physical features only: mountains, rivers, deserts, seas, islands, valleys. Countries, languages, and peoples go in languages and countries.',
  LANGUAGES_AND_COUNTRIES:
    'Political and cultural designations only: countries, languages, nationalities, and ethnicities. Landforms and physical features go in geography.',
  PLACES_AND_DIRECTIONS:
    'Buildings and places in a town or city, and directions and location words: left, right, near, far, behind.',
  TRAVEL:
    'Trips and tourism: airports, hotels, tickets, passports, sightseeing, luggage. Vehicles go in transportation.',
  TRANSPORTATION:
    'Vehicles and ways of getting around: car, bus, train, plane, driving, traffic. Trip-related words go in travel.',
  SCHOOL_AND_EDUCATION:
    'Schools and studying: classes, subjects, exams, teachers, students.',
  HOBBIES_AND_ENTERTAINMENT:
    'Sports, games, music, film, books, art, and other free-time activities.',
  POLITICS:
    'Government, elections, law, political parties, rights, and political institutions and events.',
  RELIGION:
    'Religious terms and practices: faiths, worship, holidays, scripture, religious figures and places.',
};

const DEFAULT_CATEGORY_TRANSLATIONS: Record<
  string,
  Record<DefaultCategoryKey, string>
> = {
  en: {
    BASIC_PHRASES_AND_GREETINGS: 'Basic phrases and greetings',
    QUESTION_WORDS: 'Question words',
    NUMBERS: 'Numbers',
    TIME_AND_DATES: 'Time and dates',
    DAILY_ROUTINES: 'Daily routines',
    FAMILY: 'Family',
    DESCRIBING_PEOPLE: 'Describing people',
    EMOTIONS_AND_FEELINGS: 'Emotions and feelings',
    BODY_AND_HEALTH: 'Body and health',
    OCCUPATIONS: 'Occupations',
    FOOD: 'Food',
    DRINKS: 'Drinks',
    CLOTHING: 'Clothing',
    HOME_AND_HOUSEHOLD: 'Home and household',
    COLORS: 'Colors',
    SHOPPING_AND_MONEY: 'Shopping and money',
    TECHNOLOGY: 'Technology',
    WEATHER: 'Weather',
    NATURE: 'Nature',
    ANIMALS: 'Animals',
    GEOGRAPHY: 'Geography',
    LANGUAGES_AND_COUNTRIES: 'Languages and countries',
    PLACES_AND_DIRECTIONS: 'Places and directions',
    TRAVEL: 'Travel',
    TRANSPORTATION: 'Transportation',
    SCHOOL_AND_EDUCATION: 'School and education',
    HOBBIES_AND_ENTERTAINMENT: 'Hobbies and entertainment',
    POLITICS: 'Politics',
    RELIGION: 'Religion',
  },
  ar: {
    BASIC_PHRASES_AND_GREETINGS: 'العبارات الأساسية والتحيات',
    QUESTION_WORDS: 'أدوات الاستفهام',
    NUMBERS: 'الأرقام',
    TIME_AND_DATES: 'الوقت والتواريخ',
    DAILY_ROUTINES: 'الروتين اليومي',
    FAMILY: 'العائلة',
    DESCRIBING_PEOPLE: 'وصف الأشخاص',
    EMOTIONS_AND_FEELINGS: 'المشاعر والعواطف',
    BODY_AND_HEALTH: 'الجسم والصحة',
    OCCUPATIONS: 'المهن',
    FOOD: 'الطعام',
    DRINKS: 'المشروبات',
    CLOTHING: 'الملابس',
    HOME_AND_HOUSEHOLD: 'المنزل والأدوات المنزلية',
    COLORS: 'الألوان',
    SHOPPING_AND_MONEY: 'التسوق والمال',
    TECHNOLOGY: 'التكنولوجيا',
    WEATHER: 'الطقس',
    NATURE: 'الطبيعة',
    ANIMALS: 'الحيوانات',
    GEOGRAPHY: 'الجغرافيا',
    LANGUAGES_AND_COUNTRIES: 'اللغات والدول',
    PLACES_AND_DIRECTIONS: 'الأماكن والاتجاهات',
    TRAVEL: 'السفر',
    TRANSPORTATION: 'المواصلات',
    SCHOOL_AND_EDUCATION: 'المدرسة والتعليم',
    HOBBIES_AND_ENTERTAINMENT: 'الهوايات والترفيه',
    POLITICS: 'السياسة',
    RELIGION: 'الدين',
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

// A category does not remember that it started as a default, so a description is found by name.
// Every language's name for a default points at the same description.
const DESCRIPTION_BY_NAME = new Map<string, string>();
for (const translations of Object.values(DEFAULT_CATEGORY_TRANSLATIONS)) {
  for (const key of DEFAULT_CATEGORY_KEYS) {
    DESCRIPTION_BY_NAME.set(
      normalizeCategoryName(translations[key]),
      DEFAULT_CATEGORY_DESCRIPTIONS[key],
    );
  }
}

/**
 * The description of a default category, found from its name (in any supported language, however
 * it is capitalized). Undefined for the learner's own categories, which have none.
 */
export function getDefaultCategoryDescription(
  name: string,
): string | undefined {
  return DESCRIPTION_BY_NAME.get(normalizeCategoryName(name));
}

/** Every default category's description, for tests. */
export const ALL_DEFAULT_CATEGORY_DESCRIPTIONS: readonly string[] =
  Object.values(DEFAULT_CATEGORY_DESCRIPTIONS);
