import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { ProficiencyLevel } from '../../../generated/prisma/enums';

export class CreateLanguageEnrollmentDto {
  @IsUUID()
  languageId: string;

  @IsOptional()
  @IsEnum(ProficiencyLevel)
  proficiencyLevel?: ProficiencyLevel;
}
