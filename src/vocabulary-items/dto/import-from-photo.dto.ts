import { IsUUID } from 'class-validator';

// The photo itself arrives as the multipart file field "image", not in this body.
export class ImportFromPhotoDto {
  @IsUUID()
  languageEnrollmentId: string;
}
