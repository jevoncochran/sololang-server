import { IsEnum, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PartOfSpeech } from '../../../generated/prisma/enums';
import { PROFICIENCY_BANDS, ProficiencyBand } from '../proficiency';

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
  @IsIn(PROFICIENCY_BANDS)
  proficiencyBand?: ProficiencyBand;

  @IsOptional()
  @IsUUID()
  categoryId?: string;
}
