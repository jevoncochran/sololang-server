import { BadRequestException } from '@nestjs/common';
import { AiServiceClient } from '../ai-service/ai-service.client';
import { PrismaService } from '../prisma/prisma.service';
import { PhotoImportRateLimiter } from './photo-import';
import { VocabularyItemsService } from './vocabulary-items.service';

const USER_ID = 'user-1';
const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';

// Sets up the service with a database that remembers what was saved. `target` and `native` are
// the language codes of the learner's enrollment.
function setup(target = 'sw', native = 'en') {
  const saved: Record<string, unknown>[] = [];
  const tx = {
    vocabularyItem: {
      create: jest.fn().mockImplementation(({ data }) => {
        saved.push(data);
        return { id: `item-${saved.length}` };
      }),
      findUniqueOrThrow: jest.fn().mockImplementation(() => ({
        ...saved[saved.length - 1],
        id: `item-${saved.length}`,
        categories: [],
      })),
    },
    vocabularyItemCategory: { createMany: jest.fn() },
  };
  const prisma = {
    languageEnrollment: {
      findUnique: jest.fn().mockResolvedValue({
        id: ENROLLMENT_ID,
        userId: USER_ID,
        language: { code: target },
        user: { profile: { nativeLanguage: { code: native } } },
      }),
    },
    category: {
      findMany: jest.fn().mockResolvedValue([]),
      createMany: jest.fn(),
    },
    $transaction: jest.fn().mockImplementation((fn) => fn(tx)),
  };
  const service = new VocabularyItemsService(
    prisma as unknown as PrismaService,
    {} as AiServiceClient,
    new PhotoImportRateLimiter(),
  );
  return { service, saved };
}

const item = (
  targetTerm: string,
  nativeTerm: string,
  partOfSpeech: 'NOUN' | 'PHRASE' | 'VERB' = 'NOUN',
) => ({
  targetTerm,
  nativeTerm,
  partOfSpeech,
});

describe('adding one word: capitalization', () => {
  it('saves a scanned word in lowercase', async () => {
    const { service, saved } = setup();
    await service.create(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      ...item('KIKAPU', 'LAKE'),
    });
    expect(saved[0]).toMatchObject({
      targetTerm: 'kikapu',
      nativeTerm: 'lake',
    });
  });

  it('saves an expression with a capital first letter', async () => {
    const { service, saved } = setup();
    await service.create(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      ...item('unatoka wapi?', 'where are you from?', 'PHRASE'),
    });
    expect(saved[0]).toMatchObject({
      targetTerm: 'Unatoka wapi?',
      nativeTerm: 'Where are you from?',
    });
  });

  it('does not change the transliteration, the example, or the notes', async () => {
    const { service, saved } = setup('ar', 'en');
    await service.create(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      ...item('صحراء', 'DESERT'),
      transliteration: "SaHraa'",
      exampleSentence: 'There IS sand.',
      exampleTranslation: 'Is There Sand',
      notes: 'KEEP Me',
    });
    expect(saved[0]).toMatchObject({
      targetTerm: 'صحراء',
      nativeTerm: 'desert',
      transliteration: "SaHraa'",
      exampleSentence: 'There IS sand.',
      exampleTranslation: 'Is There Sand',
      notes: 'KEEP Me',
    });
  });

  it('refuses a word that is nothing but spaces', async () => {
    const { service, saved } = setup();
    await expect(
      service.create(USER_ID, {
        languageEnrollmentId: ENROLLMENT_ID,
        ...item('   ', 'lake'),
      }),
    ).rejects.toThrow(BadRequestException);
    expect(saved).toHaveLength(0);
  });
});

describe('adding words in bulk (CSV and photo import): capitalization', () => {
  it('normalizes every row', async () => {
    const { service, saved } = setup();
    const result = await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [
        item('KIKAPU', 'BASKET'),
        item('Kwaheri', 'Goodbye'),
        item('NINAFURAHA KUKUTANA NA WEWE', 'NICE TO MEET YOU', 'PHRASE'),
        item('jina langu ni...', 'my name is...', 'PHRASE'),
      ],
    });
    expect(result.created).toBe(4);
    expect(saved.map((s) => [s.targetTerm, s.nativeTerm])).toEqual([
      ['kikapu', 'basket'],
      ['kwaheri', 'goodbye'],
      ['Ninafuraha kukutana na wewe', 'Nice to meet you'],
      ['Jina langu ni...', 'My name is...'],
    ]);
  });

  it('reports a blank row as an error and still saves the others', async () => {
    const { service, saved } = setup();
    const result = await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [
        item('KIKAPU', 'basket'),
        item('  ', 'lake'),
        item('MTI', 'TREE'),
      ],
    });
    expect(result).toMatchObject({ created: 2, skipped: 1 });
    expect(result.errors[0].row).toBe(1);
    expect(saved.map((s) => s.targetTerm)).toEqual(['kikapu', 'mti']);
  });
});

describe('capitalization depends on the language of each side', () => {
  it('capitalizes a German noun on the German side only', async () => {
    const { service, saved } = setup('de', 'en');
    await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [item('TAL', 'VALLEY', 'NOUN'), item('GEHEN', 'TO GO', 'VERB')],
    });
    expect(saved.map((s) => [s.targetTerm, s.nativeTerm])).toEqual([
      ['Tal', 'valley'],
      ['gehen', 'to go'],
    ]);
  });

  it("capitalizes a German noun when German is the learner's own language", async () => {
    const { service, saved } = setup('en', 'de');
    await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [item('VALLEY', 'tal', 'NOUN')],
    });
    expect(saved[0]).toMatchObject({ targetTerm: 'valley', nativeTerm: 'Tal' });
  });

  it('leaves Arabic alone and lowercases the English side', async () => {
    const { service, saved } = setup('ar', 'en');
    await service.createBulk(USER_ID, {
      languageEnrollmentId: ENROLLMENT_ID,
      items: [item('بركان', 'VOLCANO')],
    });
    expect(saved[0]).toMatchObject({
      targetTerm: 'بركان',
      nativeTerm: 'volcano',
    });
  });
});
