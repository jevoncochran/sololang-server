import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { AiServiceClient } from '../ai-service/ai-service.client';
import { PartOfSpeech } from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { BulkCreateVocabularyItemsDto } from './dto/bulk-create-vocabulary-items.dto';
import { CreateVocabularyItemDto } from './dto/create-vocabulary-item.dto';
import { ImportFromPhotoDto } from './dto/import-from-photo.dto';
import { WordFormInputDto } from './dto/word-form-input.dto';
import { VocabularyItemsQueryDto } from './dto/vocabulary-items-query.dto';
import { normalizeTerm } from './normalize-term';
import { normalizeTermCase } from './normalize-term-case';
import {
  ALLOWED_PHOTO_TYPES,
  PhotoImportRateLimiter,
  UploadedPhoto,
} from './photo-import';
import { proficiencyFilter } from './proficiency';
import { normalizeCategoryName } from '../categories/category-name';
import { getDefaultCategoryDescription } from '../categories/default-categories';

const SEARCH_RESULT_LIMIT = 10;
// The AI service accepts at most this many categories with a request.
const MAX_CATEGORIES_SENT_TO_AI = 200;

@Injectable()
export class VocabularyItemsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: AiServiceClient,
    private readonly photoImportRateLimiter: PhotoImportRateLimiter,
  ) {}

  // Checks the enrollment is the user's, and returns its two languages: how a word is
  // capitalized depends on the language it is written in.
  private async assertEnrollmentOwnership(
    userId: string,
    languageEnrollmentId: string,
  ) {
    const enrollment = await this.prisma.languageEnrollment.findUnique({
      where: { id: languageEnrollmentId },
      include: {
        language: true,
        user: { include: { profile: { include: { nativeLanguage: true } } } },
      },
    });

    if (!enrollment || enrollment.userId !== userId) {
      throw new NotFoundException('Language enrollment not found');
    }
    return {
      targetLanguageCode: enrollment.language?.code ?? '',
      nativeLanguageCode: enrollment.user?.profile?.nativeLanguage?.code ?? '',
    };
  }

  // The word and its meaning as they are saved: lowercase for a word, a capital first letter for
  // an expression (see normalizeTermCase).
  private normalizeTerms(
    terms: {
      targetTerm: string;
      nativeTerm: string;
      partOfSpeech: PartOfSpeech;
    },
    languages: { targetLanguageCode: string; nativeLanguageCode: string },
  ) {
    const targetTerm = normalizeTermCase(terms.targetTerm, {
      languageCode: languages.targetLanguageCode,
      partOfSpeech: terms.partOfSpeech,
    });
    const nativeTerm = normalizeTermCase(terms.nativeTerm, {
      languageCode: languages.nativeLanguageCode,
      partOfSpeech: terms.partOfSpeech,
    });
    if (!targetTerm || !nativeTerm) {
      throw new BadRequestException(
        'A word needs both the word itself and its meaning.',
      );
    }
    return { targetTerm, nativeTerm };
  }

  // The forms of a word (its plural, ...) as they are saved. They are written in the language
  // being learned, so they are cased like the word itself. A word has one form of each kind.
  private prepareForms(
    forms: WordFormInputDto[] | undefined,
    partOfSpeech: PartOfSpeech,
    languages: { targetLanguageCode: string },
  ) {
    const prepared: {
      kind: WordFormInputDto['kind'];
      term: string;
      transliteration: string | null;
    }[] = [];
    for (const form of forms ?? []) {
      if (prepared.some((other) => other.kind === form.kind)) {
        throw new BadRequestException(
          `A word can have only one ${form.kind.toLowerCase()} form.`,
        );
      }
      const term = normalizeTermCase(form.term, {
        languageCode: languages.targetLanguageCode,
        partOfSpeech,
      });
      if (!term) {
        throw new BadRequestException(
          `The ${form.kind.toLowerCase()} form can't be empty.`,
        );
      }
      prepared.push({
        kind: form.kind,
        term,
        // Not case-normalized: capitals in a transliteration can be meaningful.
        transliteration: form.transliteration?.trim() || null,
      });
    }
    return prepared;
  }

  private async assertCategoriesOwnership(
    userId: string,
    categoryIds: string[],
  ) {
    const ownedCount = await this.prisma.category.count({
      where: { id: { in: categoryIds }, userId },
    });

    if (ownedCount !== categoryIds.length) {
      throw new NotFoundException('One or more categories not found');
    }
  }

  async create(userId: string, dto: CreateVocabularyItemDto) {
    const languages = await this.assertEnrollmentOwnership(
      userId,
      dto.languageEnrollmentId,
    );
    const terms = this.normalizeTerms(dto, languages);
    const forms = this.prepareForms(dto.forms, dto.partOfSpeech, languages);
    if (dto.categoryIds?.length) {
      await this.assertCategoriesOwnership(userId, dto.categoryIds);
    }

    const item = await this.prisma.$transaction(async (tx) => {
      const created = await tx.vocabularyItem.create({
        data: {
          languageEnrollmentId: dto.languageEnrollmentId,
          targetTerm: terms.targetTerm,
          nativeTerm: terms.nativeTerm,
          partOfSpeech: dto.partOfSpeech,
          transliteration: dto.transliteration,
          notes: dto.notes,
          exampleSentence: dto.exampleSentence,
          exampleTranslation: dto.exampleTranslation,
          source: dto.source,
          promptVersion: dto.promptVersion,
        },
      });

      if (dto.categoryIds?.length) {
        await tx.vocabularyItemCategory.createMany({
          data: dto.categoryIds.map((categoryId) => ({
            vocabularyItemId: created.id,
            categoryId,
          })),
        });
      }

      if (forms.length) {
        await tx.vocabularyItemForm.createMany({
          data: forms.map((form) => ({
            vocabularyItemId: created.id,
            ...form,
          })),
        });
      }

      return tx.vocabularyItem.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          categories: { include: { category: true } },
          forms: true,
        },
      });
    });

    return this.toResponse(item);
  }

  async createBulk(userId: string, dto: BulkCreateVocabularyItemsDto) {
    const languages = await this.assertEnrollmentOwnership(
      userId,
      dto.languageEnrollmentId,
    );

    const allCategoryNames = new Set<string>();
    for (const item of dto.items) {
      for (const rawName of item.categoryNames ?? []) {
        const name = normalizeCategoryName(rawName);
        if (name) {
          allCategoryNames.add(name);
        }
      }
    }

    const existingCategories = await this.prisma.category.findMany({
      where: { userId },
    });
    const nameToId = new Map<string, string>();
    for (const category of existingCategories) {
      nameToId.set(normalizeCategoryName(category.name), category.id);
    }

    const namesToCreate = [...allCategoryNames].filter(
      (name) => !nameToId.has(name),
    );
    if (namesToCreate.length) {
      await this.prisma.category.createMany({
        data: namesToCreate.map((name) => ({ userId, name })),
      });
      const newlyCreated = await this.prisma.category.findMany({
        where: { userId, name: { in: namesToCreate } },
      });
      for (const category of newlyCreated) {
        nameToId.set(normalizeCategoryName(category.name), category.id);
      }
    }

    let created = 0;
    const errors: { row: number; message: string }[] = [];

    for (let i = 0; i < dto.items.length; i++) {
      const item = dto.items[i];
      try {
        const categoryIds = (item.categoryNames ?? [])
          .map((name) => nameToId.get(normalizeCategoryName(name)))
          .filter((id): id is string => !!id);

        const terms = this.normalizeTerms(item, languages);
        const forms = this.prepareForms(
          item.forms,
          item.partOfSpeech,
          languages,
        );

        await this.prisma.$transaction(async (tx) => {
          const vocabularyItem = await tx.vocabularyItem.create({
            data: {
              languageEnrollmentId: dto.languageEnrollmentId,
              targetTerm: terms.targetTerm,
              nativeTerm: terms.nativeTerm,
              partOfSpeech: item.partOfSpeech,
              transliteration: item.transliteration,
              notes: item.notes,
              exampleSentence: item.exampleSentence,
              exampleTranslation: item.exampleTranslation,
              source: item.source,
              promptVersion: item.promptVersion,
            },
          });

          if (categoryIds.length) {
            await tx.vocabularyItemCategory.createMany({
              data: categoryIds.map((categoryId) => ({
                vocabularyItemId: vocabularyItem.id,
                categoryId,
              })),
            });
          }

          if (forms.length) {
            await tx.vocabularyItemForm.createMany({
              data: forms.map((form) => ({
                vocabularyItemId: vocabularyItem.id,
                ...form,
              })),
            });
          }
        });

        created += 1;
      } catch (error) {
        errors.push({
          row: i,
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return { created, skipped: errors.length, errors };
  }

  /**
   * Reads a photo of a vocabulary list and returns candidate items for the learner to review.
   * Nothing is saved here: the photo is passed on and discarded, and the learner saves what they
   * confirm through the bulk endpoint.
   */
  async importFromPhoto(
    userId: string,
    dto: ImportFromPhotoDto,
    photo: UploadedPhoto | undefined,
  ) {
    if (!photo) {
      throw new BadRequestException('Attach a photo in the "image" field.');
    }
    if (!ALLOWED_PHOTO_TYPES.has(photo.mimetype)) {
      throw new UnsupportedMediaTypeException(
        'Use a JPEG, PNG, WEBP or GIF photo.',
      );
    }

    const enrollment = await this.prisma.languageEnrollment.findUnique({
      where: { id: dto.languageEnrollmentId },
      include: {
        language: true,
        user: { include: { profile: { include: { nativeLanguage: true } } } },
      },
    });
    if (!enrollment || enrollment.userId !== userId) {
      throw new NotFoundException('Language enrollment not found');
    }
    const nativeLanguage = enrollment.user.profile?.nativeLanguage;
    if (!nativeLanguage) {
      throw new BadRequestException(
        'Set your native language before importing from a photo.',
      );
    }

    // Checked last, so requests that were going to fail anyway don't use up the allowance.
    this.photoImportRateLimiter.consume(userId);

    const [categories, existingItems] = await Promise.all([
      this.prisma.category.findMany({
        where: { userId },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
        take: MAX_CATEGORIES_SENT_TO_AI,
      }),
      this.prisma.vocabularyItem.findMany({
        where: { languageEnrollmentId: dto.languageEnrollmentId },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          targetTerm: true,
          nativeTerm: true,
          categories: { select: { category: { select: { name: true } } } },
        },
      }),
    ]);

    const result = await this.aiService.extractVocabulary({
      image: {
        buffer: photo.buffer,
        mimeType: photo.mimetype,
        filename: photo.originalname,
      },
      targetLanguage: enrollment.language.code,
      nativeLanguage: nativeLanguage.code,
      // A default category carries its description, found by name; the learner's own do not.
      categories: categories.map((category) => ({
        ...category,
        description: getDefaultCategoryDescription(category.name),
      })),
    });

    // The database is the source of truth for what the learner already has, so duplicates are
    // found here and not by the AI service. The earliest matching item is the one reported.
    const existingByTerm = new Map<string, (typeof existingItems)[number]>();
    for (const existing of existingItems) {
      const key = normalizeTerm(existing.targetTerm);
      if (key && !existingByTerm.has(key)) {
        existingByTerm.set(key, existing);
      }
    }

    const items = result.items.map((item) => {
      const match = existingByTerm.get(normalizeTerm(item.targetTerm));
      return {
        ...item,
        duplicateOf: match
          ? {
              id: match.id,
              targetTerm: match.targetTerm,
              nativeTerm: match.nativeTerm,
              categories: match.categories.map((c) => c.category.name),
            }
          : null,
      };
    });

    return { ...result, items };
  }

  async findAll(userId: string, query: VocabularyItemsQueryDto) {
    await this.assertEnrollmentOwnership(userId, query.languageEnrollmentId);
    if (query.categoryId) {
      await this.assertCategoriesOwnership(userId, [query.categoryId]);
    }

    const items = await this.prisma.vocabularyItem.findMany({
      where: {
        languageEnrollmentId: query.languageEnrollmentId,
        ...(query.partOfSpeech && { partOfSpeech: query.partOfSpeech }),
        ...(query.proficiencyBand && {
          proficiency: proficiencyFilter(query.proficiencyBand),
        }),
        ...(query.categoryId && {
          categories: { some: { categoryId: query.categoryId } },
        }),
        ...(query.search && {
          OR: [
            { targetTerm: { contains: query.search, mode: 'insensitive' } },
            { nativeTerm: { contains: query.search, mode: 'insensitive' } },
            {
              forms: {
                some: { term: { contains: query.search, mode: 'insensitive' } },
              },
            },
          ],
        }),
      },
      include: {
        categories: { include: { category: true } },
        forms: true,
      },
      orderBy: { createdAt: 'desc' },
      take: query.search ? SEARCH_RESULT_LIMIT : undefined,
    });

    return items.map((item) => this.toResponse(item));
  }

  async getCounts(userId: string, languageEnrollmentId: string) {
    await this.assertEnrollmentOwnership(userId, languageEnrollmentId);

    const countBand = (band: 'RED' | 'YELLOW' | 'GREEN') =>
      this.prisma.vocabularyItem.count({
        where: { languageEnrollmentId, proficiency: proficiencyFilter(band) },
      });

    const [red, yellow, green] = await Promise.all([
      countBand('RED'),
      countBand('YELLOW'),
      countBand('GREEN'),
    ]);

    return { red, yellow, green, total: red + yellow + green };
  }

  private toResponse<
    T extends {
      categories: { category: { id: string; name: string } }[];
    },
  >(item: T) {
    const { categories, ...rest } = item;
    return { ...rest, categories: categories.map((c) => c.category) };
  }
}
