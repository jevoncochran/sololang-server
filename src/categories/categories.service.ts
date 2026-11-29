import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeCategoryName } from './category-name';
import { CategoriesQueryDto } from './dto/categories-query.dto';
import { CreateCategoryDto } from './dto/create-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private readonly prisma: PrismaService) {}

  // Category proficiency isn't stored: it's the average proficiency of the words
  // in the category (unpracticed words count as 0), computed on read so it can
  // never go stale. It is null for a category with no words.
  async findAllForUser(userId: string, query: CategoriesQueryDto) {
    const categories = await this.prisma.category.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      include: {
        vocabularyItems: {
          where: query.languageEnrollmentId
            ? {
                vocabularyItem: {
                  languageEnrollmentId: query.languageEnrollmentId,
                },
              }
            : undefined,
          select: { vocabularyItem: { select: { proficiency: true } } },
        },
      },
    });

    return categories.map(({ vocabularyItems, ...category }) => {
      const itemCount = vocabularyItems.length;
      const total = vocabularyItems.reduce(
        (sum, link) => sum + link.vocabularyItem.proficiency,
        0,
      );
      return {
        ...category,
        itemCount,
        proficiency: itemCount ? total / itemCount : null,
      };
    });
  }

  // Names are always lowercase. Creating a category that already exists (in any capitals)
  // returns the existing one instead of making a second.
  async create(userId: string, dto: CreateCategoryDto) {
    const name = normalizeCategoryName(dto.name);
    if (!name) {
      throw new BadRequestException('Category name cannot be empty');
    }
    const existing = await this.prisma.category.findFirst({
      where: { userId, name: { equals: name, mode: 'insensitive' } },
    });
    if (existing) {
      return existing;
    }
    return this.prisma.category.create({ data: { userId, name } });
  }
}
