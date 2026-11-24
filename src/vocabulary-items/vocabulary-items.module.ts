import { Module } from '@nestjs/common';
import { VocabularyItemsController } from './vocabulary-items.controller';
import { VocabularyItemsService } from './vocabulary-items.service';

@Module({
  controllers: [VocabularyItemsController],
  providers: [VocabularyItemsService],
})
export class VocabularyItemsModule {}
