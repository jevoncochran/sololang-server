import { ExerciseType } from '../../../generated/prisma/enums';
import { flashcardQuestionType } from './flashcard';
import { matchingQuestionType } from './matching';
import { multipleChoiceQuestionType } from './multiple-choice';
import { typedAnswerQuestionType } from './typed-answer';
import type { RuntimeQuestionType } from './question-type';

// Every kind of question the app can ask. A new kind is added here once it is built.
export const QUESTION_TYPES: RuntimeQuestionType[] = [
  flashcardQuestionType,
  multipleChoiceQuestionType,
  typedAnswerQuestionType,
  matchingQuestionType,
];

export function getQuestionType(
  type: ExerciseType,
): RuntimeQuestionType | undefined {
  return QUESTION_TYPES.find((kind) => kind.type === type);
}
