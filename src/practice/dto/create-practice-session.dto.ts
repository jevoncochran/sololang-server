import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import {
  ExerciseType,
  PartOfSpeech,
  PracticeSessionRequestType,
} from '../../../generated/prisma/enums';
import { SESSION_SIZES } from '../session-plan';

export const DIRECTION_SETTINGS = [
  'BOTH',
  'WORD_TO_MEANING',
  'MEANING_TO_WORD',
] as const;

export class CreatePracticeSessionDto {
  @IsUUID()
  languageEnrollmentId: string;

  @IsEnum(PracticeSessionRequestType)
  requestType: PracticeSessionRequestType;

  // For requestType CATEGORY.
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  // For requestType PART_OF_SPEECH.
  @IsOptional()
  @IsEnum(PartOfSpeech)
  partOfSpeech?: PartOfSpeech;

  // For requestType CUSTOM_SELECTION.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsUUID('all', { each: true })
  vocabularyItemIds?: string[];

  // 5, 10 or 20. Default 10.
  @IsOptional()
  @IsIn(SESSION_SIZES)
  questionCount?: number;

  // Default BOTH: a mix of word-to-meaning and meaning-to-word.
  @IsOptional()
  @IsIn(DIRECTION_SETTINGS)
  direction?: (typeof DIRECTION_SETTINGS)[number];

  // Limit the kinds of question. Default: every kind that is available.
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsEnum(ExerciseType, { each: true })
  questionTypes?: ExerciseType[];
}
