import { IsOptional, IsUUID } from 'class-validator';

export class CategoriesQueryDto {
  // When given, each category's proficiency only counts words from this enrollment.
  @IsOptional()
  @IsUUID()
  languageEnrollmentId?: string;
}
