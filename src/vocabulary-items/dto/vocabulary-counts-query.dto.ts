import { IsUUID } from 'class-validator';

export class VocabularyCountsQueryDto {
  @IsUUID()
  languageEnrollmentId: string;
}
