import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { Prisma, ProficiencyLevel } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLanguageEnrollmentDto } from './dto/create-language-enrollment.dto';

@Injectable()
export class LanguageEnrollmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateLanguageEnrollmentDto) {
    try {
      return await this.prisma.languageEnrollment.create({
        data: {
          userId,
          languageId: dto.languageId,
          proficiencyLevel: dto.proficiencyLevel ?? ProficiencyLevel.BEGINNER,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException('Already enrolled in this language');
        }
        if (error.code === 'P2003') {
          throw new BadRequestException('languageId does not reference an existing language');
        }
      }
      throw error;
    }
  }

  findAllForUser(userId: string) {
    return this.prisma.languageEnrollment.findMany({
      where: { userId },
      include: { language: true },
      orderBy: { createdAt: 'asc' },
    });
  }
}
