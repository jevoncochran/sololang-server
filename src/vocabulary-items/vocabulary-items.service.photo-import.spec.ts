import { HttpException } from '@nestjs/common';
import {
  AiExtractedItem,
  AiExtractVocabularyResponse,
  AiServiceClient,
} from '../ai-service/ai-service.client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PHOTO_IMPORT_LIMIT,
  PhotoImportRateLimiter,
  UploadedPhoto,
} from './photo-import';
import { VocabularyItemsService } from './vocabulary-items.service';

const USER_ID = 'user-1';
const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';
const DTO = { languageEnrollmentId: ENROLLMENT_ID };

const PHOTO: UploadedPhoto = {
  buffer: Buffer.from('jpeg-bytes'),
  mimetype: 'image/jpeg',
  originalname: 'page.jpg',
  size: 10,
};

function aiItem(overrides: Partial<AiExtractedItem> = {}): AiExtractedItem {
  return {
    targetTerm: 'نار',
    nativeTerm: 'fire',
    transliteration: 'naar',
    partOfSpeech: 'NOUN',
    notes: null,
    exampleSentence: 'النار حارة.',
    exampleTranslation: 'The fire is hot.',
    confidence: 'HIGH',
    suggestedCategory: null,
    warnings: [],
    ...overrides,
  } as AiExtractedItem;
}

function aiResponse(...items: AiExtractedItem[]): AiExtractVocabularyResponse {
  return {
    items,
    pageNotes: null,
    meta: { model: 'test-model', promptVersion: 'extract-vocabulary/v2' },
  };
}

function enrollment(overrides: Record<string, unknown> = {}) {
  return {
    id: ENROLLMENT_ID,
    userId: USER_ID,
    language: { code: 'ar' },
    user: { profile: { nativeLanguage: { code: 'en' } } },
    ...overrides,
  };
}

function setup() {
  const prisma = {
    languageEnrollment: {
      findUnique: jest.fn().mockResolvedValue(enrollment()),
    },
    category: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'cat-nature', name: 'Nature' }]),
    },
    vocabularyItem: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      createMany: jest.fn(),
    },
    vocabularyItemCategory: { createMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const ai = {
    extractVocabulary: jest.fn().mockResolvedValue(aiResponse(aiItem())),
  };
  const limiter = new PhotoImportRateLimiter();
  const service = new VocabularyItemsService(
    prisma as unknown as PrismaService,
    ai as unknown as AiServiceClient,
    limiter,
  );
  return { prisma, ai, limiter, service };
}

async function statusOf(
  promise: Promise<unknown>,
): Promise<number | undefined> {
  try {
    await promise;
  } catch (error) {
    return error instanceof HttpException ? error.getStatus() : undefined;
  }
  return undefined;
}

describe('VocabularyItemsService.importFromPhoto', () => {
  it('sends the photo, the language codes and the learner’s categories to the AI service', async () => {
    const { ai, service } = setup();

    await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(ai.extractVocabulary).toHaveBeenCalledWith({
      image: {
        buffer: PHOTO.buffer,
        mimeType: 'image/jpeg',
        filename: 'page.jpg',
      },
      targetLanguage: 'ar',
      nativeLanguage: 'en',
      // "Nature" is a default category, so it travels with its description.
      categories: [
        {
          id: 'cat-nature',
          name: 'Nature',
          description: expect.stringContaining('natural environment'),
        },
      ],
    });
  });

  it('sends a default category with its description and the learner’s own category without one', async () => {
    const { prisma, ai, service } = setup();
    prisma.category.findMany.mockResolvedValue([
      { id: 'cat-geo', name: 'geography' },
      { id: 'cat-countries', name: 'Languages And Countries' },
      { id: 'cat-sky', name: 'sky and space' },
    ]);

    await service.importFromPhoto(USER_ID, DTO, PHOTO);

    const sent = ai.extractVocabulary.mock.calls[0][0].categories;
    expect(sent[0].description).toContain('Landforms and physical features');
    expect(sent[1].description).toContain(
      'Political and cultural designations',
    );
    expect(sent[2].description).toBeUndefined();
    // Not even an empty field: the AI service must see the category as it always did.
    expect(JSON.parse(JSON.stringify(sent[2]))).toEqual({
      id: 'cat-sky',
      name: 'sky and space',
    });
  });

  it('returns the AI result with duplicateOf null when nothing matches', async () => {
    const { service } = setup();

    const result = await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(result.meta).toEqual({
      model: 'test-model',
      promptVersion: 'extract-vocabulary/v2',
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      targetTerm: 'نار',
      duplicateOf: null,
    });
  });

  it('flags words already in the bank, even when the vowel marks differ', async () => {
    const { prisma, ai, service } = setup();
    prisma.vocabularyItem.findMany.mockResolvedValue([
      {
        id: 'item-1',
        targetTerm: 'وَادِي',
        nativeTerm: 'valley',
        categories: [{ category: { name: 'Nature' } }],
      },
    ]);
    ai.extractVocabulary.mockResolvedValue(
      aiResponse(
        aiItem({ targetTerm: 'وادي', nativeTerm: 'valley' }),
        aiItem(),
      ),
    );

    const { items } = await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(items[0].duplicateOf).toEqual({
      id: 'item-1',
      targetTerm: 'وَادِي',
      nativeTerm: 'valley',
      categories: ['Nature'],
    });
    expect(items[1].duplicateOf).toBeNull();
  });

  it('does not treat a singular and its plural as duplicates', async () => {
    const { prisma, ai, service } = setup();
    prisma.vocabularyItem.findMany.mockResolvedValue([
      { id: 'item-1', targetTerm: 'جسر', nativeTerm: 'bridge', categories: [] },
    ]);
    ai.extractVocabulary.mockResolvedValue(
      aiResponse(aiItem({ targetTerm: 'جسور' })),
    );

    const { items } = await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(items[0].duplicateOf).toBeNull();
  });

  it('reports the earliest item when the bank already has the word twice', async () => {
    const { prisma, service } = setup();
    prisma.vocabularyItem.findMany.mockResolvedValue([
      { id: 'first', targetTerm: 'نار', nativeTerm: 'fire', categories: [] },
      { id: 'second', targetTerm: 'نار', nativeTerm: 'flame', categories: [] },
    ]);

    const { items } = await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(items[0].duplicateOf?.id).toBe('first');
  });

  it('only compares against the enrollment being imported into', async () => {
    const { prisma, service } = setup();

    await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(prisma.vocabularyItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { languageEnrollmentId: ENROLLMENT_ID },
      }),
    );
  });

  it('saves nothing', async () => {
    const { prisma, service } = setup();

    await service.importFromPhoto(USER_ID, DTO, PHOTO);

    expect(prisma.vocabularyItem.create).not.toHaveBeenCalled();
    expect(prisma.vocabularyItem.createMany).not.toHaveBeenCalled();
    expect(prisma.vocabularyItemCategory.createMany).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  describe('rejects the request before spending anything', () => {
    it('with no photo (400)', async () => {
      const { ai, service } = setup();
      expect(
        await statusOf(service.importFromPhoto(USER_ID, DTO, undefined)),
      ).toBe(400);
      expect(ai.extractVocabulary).not.toHaveBeenCalled();
    });

    it('with a file type that is not an allowed image (415)', async () => {
      const { ai, service } = setup();
      const pdf = { ...PHOTO, mimetype: 'application/pdf' };
      expect(await statusOf(service.importFromPhoto(USER_ID, DTO, pdf))).toBe(
        415,
      );
      const heic = { ...PHOTO, mimetype: 'image/heic' };
      expect(await statusOf(service.importFromPhoto(USER_ID, DTO, heic))).toBe(
        415,
      );
      expect(ai.extractVocabulary).not.toHaveBeenCalled();
    });

    it('for an enrollment that does not exist (404)', async () => {
      const { prisma, ai, service } = setup();
      prisma.languageEnrollment.findUnique.mockResolvedValue(null);
      expect(await statusOf(service.importFromPhoto(USER_ID, DTO, PHOTO))).toBe(
        404,
      );
      expect(ai.extractVocabulary).not.toHaveBeenCalled();
    });

    it('for someone else’s enrollment (404, same as not found)', async () => {
      const { prisma, ai, service } = setup();
      prisma.languageEnrollment.findUnique.mockResolvedValue(
        enrollment({ userId: 'someone-else' }),
      );
      expect(await statusOf(service.importFromPhoto(USER_ID, DTO, PHOTO))).toBe(
        404,
      );
      expect(ai.extractVocabulary).not.toHaveBeenCalled();
    });

    it('when the learner has no native language set (400)', async () => {
      const { prisma, ai, service } = setup();
      prisma.languageEnrollment.findUnique.mockResolvedValue(
        enrollment({ user: { profile: null } }),
      );
      expect(await statusOf(service.importFromPhoto(USER_ID, DTO, PHOTO))).toBe(
        400,
      );
      expect(ai.extractVocabulary).not.toHaveBeenCalled();
    });
  });

  describe('rate limiting', () => {
    it('answers 429 once the limit is reached, without calling the AI service', async () => {
      const { ai, service } = setup();
      for (let i = 0; i < PHOTO_IMPORT_LIMIT; i++) {
        await service.importFromPhoto(USER_ID, DTO, PHOTO);
      }
      expect(ai.extractVocabulary).toHaveBeenCalledTimes(PHOTO_IMPORT_LIMIT);

      expect(await statusOf(service.importFromPhoto(USER_ID, DTO, PHOTO))).toBe(
        429,
      );
      expect(ai.extractVocabulary).toHaveBeenCalledTimes(PHOTO_IMPORT_LIMIT);
    });

    it('is not used up by requests that were rejected for other reasons', async () => {
      const { ai, service } = setup();
      for (let i = 0; i < PHOTO_IMPORT_LIMIT + 5; i++) {
        await statusOf(service.importFromPhoto(USER_ID, DTO, undefined));
      }

      await service.importFromPhoto(USER_ID, DTO, PHOTO);

      expect(ai.extractVocabulary).toHaveBeenCalledTimes(1);
    });
  });

  it('passes AI service failures through unchanged', async () => {
    const { ai, service } = setup();
    ai.extractVocabulary.mockRejectedValue(
      new HttpException('Photo reading is down.', 503),
    );

    expect(await statusOf(service.importFromPhoto(USER_ID, DTO, PHOTO))).toBe(
      503,
    );
  });
});
