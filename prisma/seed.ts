import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

// Reference data the app needs in every environment. Safe to run repeatedly.
const languages = [
  { code: 'en', nativeName: 'English', isRtl: false },
  { code: 'ar', nativeName: 'العربية', isRtl: true },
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
