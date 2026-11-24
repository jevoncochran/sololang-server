import { Module } from '@nestjs/common';
import { LanguageEnrollmentsController } from './language-enrollments.controller';
import { LanguageEnrollmentsService } from './language-enrollments.service';

@Module({
  controllers: [LanguageEnrollmentsController],
  providers: [LanguageEnrollmentsService],
})
export class LanguageEnrollmentsModule {}
