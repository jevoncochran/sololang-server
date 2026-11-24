import { Injectable, NotFoundException } from '@nestjs/common';
import { Difficulty } from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { BulkCreateVocabularyItemsDto } from './dto/bulk-create-vocabulary-items.dto';
import { CreateVocabularyItemDto } from './dto/create-vocabulary-item.dto';
import { VocabularyItemsQueryDto } from './dto/vocabulary-items-query.dto';

const SEARCH_RESULT_LIMIT = 10;

@Injectable()
export class VocabularyItemsService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertEnrollmentOwnership(userId: string, languageEnrollmentId: string) {
    const enrollment = await this.prisma.languageEnrollment.findUnique({
      where: { id: languageEnrollmentId },
    });

    if (!enrollment || enrollment.userId !== userId) {
      throw new NotFoundException('Language enrollment not found');
    }
  }

  private async assertCategoriesOwnership(userId: string, categoryIds: string[]) {
    const ownedCount = await this.prisma.category.count({
      where: { id: { in: categoryIds }, userId },
    });

    if (ownedCount !== categoryIds.length) {
      throw new NotFoundException('One or more categories not found');
    }
  }

  async create(userId: string, dto: CreateVocabularyItemDto) {
    await this.assertEnrollmentOwnership(userId, dto.languageEnrollmentId);
    if (dto.categoryIds?.length) {
      await this.assertCategoriesOwnership(userId, dto.categoryIds);
    }

    const item = await this.prisma.$transaction(async (tx) => {
      const created = await tx.vocabularyItem.create({
        data: {
          languageEnrollmentId: dto.languageEnrollmentId,
          targetTerm: dto.targetTerm,
          nativeTerm: dto.nativeTerm,
          partOfSpeech: dto.partOfSpeech,
          transliteration: dto.transliteration,
          notes: dto.notes,
          exampleSentence: dto.exampleSentence,
          difficulty: dto.difficulty ?? Difficulty.RED,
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

      return tx.vocabularyItem.findUniqueOrThrow({
        where: { id: created.id },
        include: { categories: { include: { category: true } } },
      });
    });

    return this.toResponse(item);
  }

  async createBulk(userId: string, dto: BulkCreateVocabularyItemsDto) {
    await this.assertEnrollmentOwnership(userId, dto.languageEnrollmentId);

    const allCategoryNames = new Set<string>();
    for (const item of dto.items) {
      for (const name of item.categoryNames ?? []) {
        if (name.trim()) {
          allCategoryNames.add(name.trim());
        }
      }
    }

    const existingCategories = await this.prisma.category.findMany({ where: { userId } });
    const nameToId = new Map<string, string>();
    for (const category of existingCategories) {
      nameToId.set(category.name.toLowerCase(), category.id);
    }

    const namesToCreate = [...allCategoryNames].filter((name) => !nameToId.has(name.toLowerCase()));
    if (namesToCreate.length) {
      await this.prisma.category.createMany({
        data: namesToCreate.map((name) => ({ userId, name })),
      });
      const newlyCreated = await this.prisma.category.findMany({
        where: { userId, name: { in: namesToCreate } },
      });
      for (const category of newlyCreated) {
        nameToId.set(category.name.toLowerCase(), category.id);
      }
    }

    let created = 0;
    const errors: { row: number; message: string }[] = [];

    for (let i = 0; i < dto.items.length; i++) {
      const item = dto.items[i];
      try {
        const categoryIds = (item.categoryNames ?? [])
          .map((name) => nameToId.get(name.trim().toLowerCase()))
          .filter((id): id is string => !!id);

        await this.prisma.$transaction(async (tx) => {
          const vocabularyItem = await tx.vocabularyItem.create({
            data: {
              languageEnrollmentId: dto.languageEnrollmentId,
              targetTerm: item.targetTerm,
              nativeTerm: item.nativeTerm,
              partOfSpeech: item.partOfSpeech,
              transliteration: item.transliteration,
              notes: item.notes,
              exampleSentence: item.exampleSentence,
              difficulty: item.difficulty ?? Difficulty.RED,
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
        });

        created += 1;
      } catch (error) {
        errors.push({ row: i, message: error instanceof Error ? error.message : 'Unknown error' });
      }
    }

    return { created, skipped: errors.length, errors };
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
        ...(query.difficulty && { difficulty: query.difficulty }),
        ...(query.categoryId && { categories: { some: { categoryId: query.categoryId } } }),
        ...(query.search && {
          OR: [
            { targetTerm: { contains: query.search, mode: 'insensitive' } },
            { nativeTerm: { contains: query.search, mode: 'insensitive' } },
          ],
        }),
      },
      include: { categories: { include: { category: true } } },
      orderBy: { createdAt: 'desc' },
      take: query.search ? SEARCH_RESULT_LIMIT : undefined,
    });

    return items.map((item) => this.toResponse(item));
  }

  async getCounts(userId: string, languageEnrollmentId: string) {
    await this.assertEnrollmentOwnership(userId, languageEnrollmentId);

    const grouped = await this.prisma.vocabularyItem.groupBy({
      by: ['difficulty'],
      where: { languageEnrollmentId },
      _count: true,
    });

    const counts = { red: 0, yellow: 0, green: 0 };
    for (const group of grouped) {
      if (group.difficulty === Difficulty.RED) counts.red = group._count;
      if (group.difficulty === Difficulty.YELLOW) counts.yellow = group._count;
      if (group.difficulty === Difficulty.GREEN) counts.green = group._count;
    }

    return { ...counts, total: counts.red + counts.yellow + counts.green };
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
