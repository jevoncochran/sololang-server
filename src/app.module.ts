import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { LanguagesModule } from './languages/languages.module';
import { LanguageEnrollmentsModule } from './language-enrollments/language-enrollments.module';
import { CategoriesModule } from './categories/categories.module';
import { VocabularyItemsModule } from './vocabulary-items/vocabulary-items.module';

@Module({
  imports: [
    PrismaModule,
    UsersModule,
    AuthModule,
    LanguagesModule,
    LanguageEnrollmentsModule,
    CategoriesModule,
    VocabularyItemsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
