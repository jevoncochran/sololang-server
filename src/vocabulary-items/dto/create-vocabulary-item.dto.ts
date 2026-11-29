import {
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PartOfSpeech, VocabularyItemSource } from '../../../generated/prisma/enums';

export class CreateVocabularyItemDto {
  @IsUUID()
  languageEnrollmentId: string;

  @IsString()
  @IsNotEmpty()
  targetTerm: string;

  @IsString()
  @IsNotEmpty()
  nativeTerm: string;

  @IsEnum(PartOfSpeech)
  partOfSpeech: PartOfSpeech;

  @IsOptional()
  @IsString()
  transliteration?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  exampleSentence?: string;

  @IsOptional()
  @IsString()
  exampleTranslation?: string;

  @IsOptional()
  @IsEnum(VocabularyItemSource)
  source?: VocabularyItemSource;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  promptVersion?: string;

  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true })
  categoryIds?: string[];
}
