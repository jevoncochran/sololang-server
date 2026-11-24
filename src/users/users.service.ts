import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { getDefaultCategoryNames } from '../categories/default-categories';
import { CreateUserDto } from './dto/create-user.dto';

const SALT_ROUNDS = 12;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const passwordHash = await bcrypt.hash(dto.password, SALT_ROUNDS);

    try {
      const user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
          },
        });

        const profile = await tx.profile.create({
          data: {
            userId: created.id,
            firstName: dto.firstName,
            lastName: dto.lastName,
            avatarUrl: dto.avatarUrl,
            nativeLanguageId: dto.nativeLanguageId,
          },
          include: { nativeLanguage: true },
        });

        const categoryNames = getDefaultCategoryNames(profile.nativeLanguage.code);
        await tx.category.createMany({
          data: categoryNames.map((name) => ({ userId: created.id, name })),
        });

        return tx.user.findUniqueOrThrow({
          where: { id: created.id },
          include: { profile: true },
        });
      });

      const { passwordHash: _passwordHash, ...safeUser } = user;
      return safeUser;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') {
          throw new ConflictException('A user with this email already exists');
        }
        if (error.code === 'P2003') {
          throw new BadRequestException('nativeLanguageId does not reference an existing language');
        }
      }
      throw error;
    }
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findByIdWithProfile(id: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id },
      include: { profile: true },
    });

    const { passwordHash: _passwordHash, ...safeUser } = user;
    return safeUser;
  }
}
