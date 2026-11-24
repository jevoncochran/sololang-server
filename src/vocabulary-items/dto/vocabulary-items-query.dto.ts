import { IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';
import { Difficulty, PartOfSpeech } from '../../../generated/prisma/enums';

export class VocabularyItemsQueryDto {
  @IsUUID()
  languageEnrollmentId: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(PartOfSpeech)
  partOfSpeech?: PartOfSpeech;

  @IsOptional()
  @IsEnum(Difficulty)
  difficulty?: Difficulty;

  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
