import { IsArray, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID } from 'class-validator';
import { Difficulty, PartOfSpeech } from '../../../generated/prisma/enums';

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
  @IsArray()
  @IsUUID('4', { each: true })
  categoryIds?: string[];

  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;
}
