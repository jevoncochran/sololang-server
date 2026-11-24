import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { Difficulty, PartOfSpeech } from '../../../generated/prisma/enums';

export class BulkVocabularyItemInputDto {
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
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  categoryNames?: string[];
}
