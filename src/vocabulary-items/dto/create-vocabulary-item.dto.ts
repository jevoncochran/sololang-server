import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PartOfSpeech, VocabularyItemSource } from '../../../generated/prisma/enums';
import { MAX_FORMS_PER_WORD, WordFormInputDto } from './word-form-input.dto';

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

  // Other forms of the word, such as its plural.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_FORMS_PER_WORD)
  @ValidateNested({ each: true })
  @Type(() => WordFormInputDto)
  forms?: WordFormInputDto[];
}
