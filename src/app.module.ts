import { Module } from '@nestjs/common';
import { HealthModule } from './health/health.module';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { LanguagesModule } from './languages/languages.module';
import { LanguageEnrollmentsModule } from './language-enrollments/language-enrollments.module';
import { CategoriesModule } from './categories/categories.module';
import { VocabularyItemsModule } from './vocabulary-items/vocabulary-items.module';
import { PracticeModule } from './practice/practice.module';

@Module({
  imports: [
    PrismaModule,
    HealthModule,
    UsersModule,
    AuthModule,
    LanguagesModule,
    LanguageEnrollmentsModule,
    CategoriesModule,
    VocabularyItemsModule,
    PracticeModule,
  ],
})
export class AppModule {}
