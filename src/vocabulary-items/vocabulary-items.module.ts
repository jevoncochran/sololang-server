import { Module } from '@nestjs/common';
import { AiServiceModule } from '../ai-service/ai-service.module';
import { PhotoImportRateLimiter } from './photo-import';
import { VocabularyItemsController } from './vocabulary-items.controller';
import { VocabularyItemsService } from './vocabulary-items.service';

@Module({
  imports: [AiServiceModule],
  controllers: [VocabularyItemsController],
  providers: [VocabularyItemsService, PhotoImportRateLimiter],
})
export class VocabularyItemsModule {}
