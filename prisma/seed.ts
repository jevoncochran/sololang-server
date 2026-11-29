import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Reference data the app needs in every environment. Safe to run repeatedly.
// Common languages a learner might study (or speak natively). Add more here and re-run the seed.
const languages = [
  { code: 'en', nativeName: 'English', isRtl: false },
  { code: 'es', nativeName: 'Español', isRtl: false },
  { code: 'fr', nativeName: 'Français', isRtl: false },
  { code: 'de', nativeName: 'Deutsch', isRtl: false },
  { code: 'it', nativeName: 'Italiano', isRtl: false },
  { code: 'pt', nativeName: 'Português', isRtl: false },
  { code: 'nl', nativeName: 'Nederlands', isRtl: false },
  { code: 'sv', nativeName: 'Svenska', isRtl: false },
  { code: 'da', nativeName: 'Dansk', isRtl: false },
  { code: 'no', nativeName: 'Norsk', isRtl: false },
  { code: 'fi', nativeName: 'Suomi', isRtl: false },
  { code: 'pl', nativeName: 'Polski', isRtl: false },
  { code: 'ru', nativeName: 'Русский', isRtl: false },
  { code: 'uk', nativeName: 'Українська', isRtl: false },
  { code: 'tr', nativeName: 'Türkçe', isRtl: false },
  { code: 'el', nativeName: 'Ελληνικά', isRtl: false },
  { code: 'ar', nativeName: 'العربية', isRtl: true },
  { code: 'he', nativeName: 'עברית', isRtl: true },
  { code: 'fa', nativeName: 'فارسی', isRtl: true },
  { code: 'ur', nativeName: 'اردو', isRtl: true },
  { code: 'hi', nativeName: 'हिन्दी', isRtl: false },
  { code: 'bn', nativeName: 'বাংলা', isRtl: false },
  { code: 'ta', nativeName: 'தமிழ்', isRtl: false },
  { code: 'zh', nativeName: '中文', isRtl: false },
  { code: 'ja', nativeName: '日本語', isRtl: false },
  { code: 'ko', nativeName: '한국어', isRtl: false },
  { code: 'vi', nativeName: 'Tiếng Việt', isRtl: false },
  { code: 'th', nativeName: 'ไทย', isRtl: false },
  { code: 'id', nativeName: 'Bahasa Indonesia', isRtl: false },
  { code: 'ms', nativeName: 'Bahasa Melayu', isRtl: false },
  { code: 'tl', nativeName: 'Tagalog', isRtl: false },
  { code: 'sw', nativeName: 'Kiswahili', isRtl: false },
  { code: 'am', nativeName: 'አማርኛ', isRtl: false },
  { code: 'yo', nativeName: 'Yorùbá', isRtl: false },
  { code: 'zu', nativeName: 'isiZulu', isRtl: false },
  { code: 'ha', nativeName: 'Hausa', isRtl: false },
  { code: 'so', nativeName: 'Soomaali', isRtl: false },
  { code: 'af', nativeName: 'Afrikaans', isRtl: false },
];

async function main() {
  for (const language of languages) {
    await prisma.language.upsert({
      where: { code: language.code },
      update: { nativeName: language.nativeName, isRtl: language.isRtl },
      create: language,
    });
  }
  console.log(`Seeded ${languages.length} languages.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
