import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsUUID, ValidateNested } from 'class-validator';
import { BulkVocabularyItemInputDto } from './bulk-vocabulary-item-input.dto';

export class BulkCreateVocabularyItemsDto {
  @IsUUID()
  languageEnrollmentId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BulkVocabularyItemInputDto)
  items: BulkVocabularyItemInputDto[];
}
