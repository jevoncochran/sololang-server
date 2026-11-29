import { IsIn, IsObject, IsOptional, IsUUID } from 'class-validator';

export const GIVE_UP_ACTIONS = ['DONT_REMEMBER', 'SKIP'] as const;

export class SubmitAnswerDto {
  @IsUUID()
  exerciseId: string;

  // The learner's answer. Its shape depends on the kind of question.
  @IsOptional()
  @IsObject()
  answer?: Record<string, unknown>;

  // Instead of an answer: "I don't remember" counts as wrong; skipping scores nothing.
  @IsOptional()
  @IsIn(GIVE_UP_ACTIONS)
  giveUp?: (typeof GIVE_UP_ACTIONS)[number];
}
