import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { VocabularyItemFormKind } from '../../../generated/prisma/enums';

export const MAX_FORM_LENGTH = 200;
// A word has one form of each kind, so this is far more than will ever be sent.
export const MAX_FORMS_PER_WORD = 10;

// A grammatical form of a word, in the language being learned: its plural, for example. A term
// can list alternatives ("a / b") for a word that has more than one.
export class WordFormInputDto {
  @IsEnum(VocabularyItemFormKind)
  kind: VocabularyItemFormKind;

  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_FORM_LENGTH)
  term: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_FORM_LENGTH)
  transliteration?: string;
}
