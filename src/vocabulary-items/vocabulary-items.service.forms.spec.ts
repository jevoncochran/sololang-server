import { BadRequestException, HttpException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AiServiceClient } from '../ai-service/ai-service.client';
import { PrismaService } from '../prisma/prisma.service';
import { BulkCreateVocabularyItemsDto } from './dto/bulk-create-vocabulary-items.dto';
import { CreateVocabularyItemDto } from './dto/create-vocabulary-item.dto';
import { PhotoImportRateLimiter } from './photo-import';
import { VocabularyItemsService } from './vocabulary-items.service';

const USER_ID = 'user-1';
const ENROLLMENT_ID = '11111111-1111-4111-8111-111111111111';

// A database that remembers what was saved. `target` and `native` are the language codes of the
// learner's enrollment.
function setup(target = 'ar', native = 'en') {
  const saved: Record<string, unknown>[] = [];
  const savedForms: Record<string, unknown>[] = [];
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
        forms: savedForms.filter(
          (form) => form.vocabularyItemId === `item-${saved.length}`,
        ),
      })),
    },
    vocabularyItemCategory: { createMany: jest.fn() },
    vocabularyItemForm: {
      createMany: jest.fn().mockImplementation(({ data }) => {
        savedForms.push(...data);
      }),
    },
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
    vocabularyItem: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn().mockImplementation((fn) => fn(tx)),
  };
  const service = new VocabularyItemsService(
    prisma as unknown as PrismaService,
    {} as AiServiceClient,
    new PhotoImportRateLimiter(),
  );
  return { service, prisma, tx, saved, savedForms };
}

const word = (forms?: unknown[], targetTerm = 'جبل', nativeTerm = 'mountain') =>
  ({
    languageEnrollmentId: ENROLLMENT_ID,
    targetTerm,
    nativeTerm,
    partOfSpeech: 'NOUN' as const,
    forms,
  }) as unknown as CreateVocabularyItemDto;

describe('VocabularyItemsService: forms of a word', () => {
  describe('create', () => {
    it('saves the plural as a form of the word and returns it', async () => {
      const { service, savedForms } = setup();

      const result = await service.create(
        USER_ID,
        word([{ kind: 'PLURAL', term: 'جبال', transliteration: 'jibaal' }]),
      );

      expect(savedForms).toEqual([
        {
          vocabularyItemId: 'item-1',
          kind: 'PLURAL',
          term: 'جبال',
          transliteration: 'jibaal',
        },
      ]);
      expect(result.forms).toHaveLength(1);
    });

    it('saves nothing extra for a word with no forms', async () => {
      const { service, tx } = setup();

      await service.create(USER_ID, word());
      await service.create(USER_ID, word([]));

      expect(tx.vocabularyItemForm.createMany).not.toHaveBeenCalled();
    });

    it('cases the plural like the word, and leaves a transliteration as written', async () => {
      const { service, savedForms } = setup('en', 'ar');

      await service.create(
        USER_ID,
        word(
          [{ kind: 'PLURAL', term: '  MICE ', transliteration: ' maYs ' }],
          'MOUSE',
          'فأر',
        ),
      );

      expect(savedForms[0]).toMatchObject({
        term: 'mice',
        transliteration: 'maYs',
      });
    });

    it('keeps alternatives in one plural', async () => {
      const { service, savedForms } = setup();

      await service.create(
        USER_ID,
        word([{ kind: 'PLURAL', term: 'أرجل  /  أرجُل' }]),
      );

      expect(savedForms[0].term).toBe('أرجل / أرجُل');
    });

    it('saves a blank transliteration as none', async () => {
      const { service, savedForms } = setup();

      await service.create(
        USER_ID,
        word([{ kind: 'PLURAL', term: 'جبال', transliteration: '   ' }]),
      );

      expect(savedForms[0].transliteration).toBeNull();
    });

    it('rejects two forms of the same kind (400) and saves nothing', async () => {
      const { service, tx } = setup();

      const attempt = service.create(
        USER_ID,
        word([
          { kind: 'PLURAL', term: 'جبال' },
          { kind: 'PLURAL', term: 'أجبل' },
        ]),
      );

      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      expect(tx.vocabularyItem.create).not.toHaveBeenCalled();
    });

    it('rejects a form with nothing in it (400)', async () => {
      const { service, tx } = setup();

      const attempt = service.create(
        USER_ID,
        word([{ kind: 'PLURAL', term: '   ' }]),
      );

      await expect(attempt).rejects.toBeInstanceOf(HttpException);
      expect(tx.vocabularyItem.create).not.toHaveBeenCalled();
    });
  });

  describe('createBulk', () => {
    const bulkItem = (targetTerm: string, forms?: unknown[]) => ({
      targetTerm,
      nativeTerm: 'x',
      partOfSpeech: 'NOUN' as const,
      forms,
    });

    it('saves each word’s forms with it', async () => {
      const { service, savedForms } = setup();

      const result = await service.createBulk(USER_ID, {
        languageEnrollmentId: ENROLLMENT_ID,
        items: [
          bulkItem('جبل', [{ kind: 'PLURAL', term: 'جبال' }]),
          bulkItem('نجم'),
          bulkItem('زهرة', [{ kind: 'PLURAL', term: 'زهور' }]),
        ],
      } as unknown as BulkCreateVocabularyItemsDto);

      expect(result).toEqual({ created: 3, skipped: 0, errors: [] });
      expect(
        savedForms.map((form) => [form.vocabularyItemId, form.term]),
      ).toEqual([
        ['item-1', 'جبال'],
        ['item-3', 'زهور'],
      ]);
    });

    it('reports a word whose forms are wrong as a skipped row and still saves the rest', async () => {
      const { service, saved } = setup();

      const result = await service.createBulk(USER_ID, {
        languageEnrollmentId: ENROLLMENT_ID,
        items: [
          bulkItem('جبل', [
            { kind: 'PLURAL', term: 'جبال' },
            { kind: 'PLURAL', term: 'أجبل' },
          ]),
          bulkItem('نجم'),
        ],
      } as unknown as BulkCreateVocabularyItemsDto);

      expect(result.created).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.errors[0].row).toBe(0);
      expect(saved).toHaveLength(1);
    });
  });

  describe('findAll', () => {
    it('returns each word with its forms', async () => {
      const { service, prisma } = setup();

      await service.findAll(USER_ID, {
        languageEnrollmentId: ENROLLMENT_ID,
      } as never);

      expect(prisma.vocabularyItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          include: expect.objectContaining({ forms: true }),
        }),
      );
    });

    it('finds a word by its plural when searching', async () => {
      const { service, prisma } = setup();

      await service.findAll(USER_ID, {
        languageEnrollmentId: ENROLLMENT_ID,
        search: 'جبال',
      } as never);

      const where = prisma.vocabularyItem.findMany.mock.calls[0][0].where;
      expect(where.OR).toContainEqual({
        forms: { some: { term: { contains: 'جبال', mode: 'insensitive' } } },
      });
    });
  });
});

describe('forms in a request body', () => {
  const body = (forms: unknown) =>
    plainToInstance(CreateVocabularyItemDto, {
      languageEnrollmentId: ENROLLMENT_ID,
      targetTerm: 'جبل',
      nativeTerm: 'mountain',
      partOfSpeech: 'NOUN',
      forms,
    });

  it('accepts a plural with or without a transliteration', async () => {
    expect(
      await validate(
        body([
          { kind: 'PLURAL', term: 'جبال' },
          { kind: 'PLURAL', term: 'جبال', transliteration: 'jibaal' },
        ]),
      ),
    ).toHaveLength(0);
  });

  it('accepts a body with no forms', async () => {
    expect(await validate(body(undefined))).toHaveLength(0);
  });

  it.each([
    ['an unknown kind', [{ kind: 'DUAL', term: 'جبلان' }]],
    ['an empty term', [{ kind: 'PLURAL', term: '' }]],
    ['a term that is too long', [{ kind: 'PLURAL', term: 'ب'.repeat(201) }]],
    ['a missing term', [{ kind: 'PLURAL' }]],
    ['forms that are not a list', { kind: 'PLURAL', term: 'جبال' }],
    [
      'far too many forms',
      Array.from({ length: 11 }, () => ({ kind: 'PLURAL', term: 'ب' })),
    ],
  ])('rejects %s', async (_name, forms) => {
    expect((await validate(body(forms))).length).toBeGreaterThan(0);
  });
});
