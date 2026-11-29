import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { ExerciseType } from '../../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { dontRememberAnswer, skippedQuestion } from './answer-marking';
import { CreatePracticeSessionDto } from './dto/create-practice-session.dto';
import { SubmitAnswerDto } from './dto/submit-answer.dto';
import { pickDirection } from './question-direction';
import { QUESTION_TYPES, getQuestionType } from './question-types';
import type {
  LanguageContext,
  QuestionFeedback,
  RuntimeQuestionType,
  StoredQuestion,
  WordMark,
  WordSnapshot,
} from './question-types/question-type';
import {
  applyAnswer,
  counterChange,
  proficiencyBand,
} from './proficiency-update';
import {
  AttemptRecord,
  DEFAULT_SESSION_SIZE,
  MAX_QUESTIONS_PER_WORD,
  mistakeTypeFor,
  retryGap,
  SessionSummary,
  shuffled,
  summarize,
} from './session-plan';
import { buildWordFilter, selectWords } from './word-selection';

const WORD_FIELDS = {
  id: true,
  targetTerm: true,
  nativeTerm: true,
  transliteration: true,
  exampleSentence: true,
  exampleTranslation: true,
  partOfSpeech: true,
} as const;

// What the screen is shown for the question it is on.
export interface QuestionView {
  exerciseId: string;
  type: ExerciseType;
  // 1-based position in the session.
  position: number;
  content: object;
}

export interface SessionState {
  id: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  requestType: string;
  // The languages the session is in, so the screen can label things correctly.
  targetLanguageCode: string;
  nativeLanguageCode: string;
  // Questions in the session so far. A missed word's retry adds one.
  total: number;
  answered: number;
  current: QuestionView | null;
  // Only once the session is finished.
  summary: SessionSummary | null;
}

export interface AnsweredWord {
  vocabularyItemId: string;
  verdict: WordMark['verdict'];
  outcome: WordMark['outcome'];
  nearMissReason: WordMark['nearMissReason'];
  proficiencyBefore: number;
  proficiencyAfter: number;
  bandBefore: string;
  bandAfter: string;
  moved: 'UP' | 'DOWN' | 'SAME';
}

export interface AnswerResult {
  exerciseId: string;
  words: AnsweredWord[];
  feedback: QuestionFeedback;
  session: SessionState;
}

type SessionRecord = Prisma.PracticeSessionGetPayload<{
  include: {
    languageEnrollment: {
      include: {
        language: true;
        user: { include: { profile: { include: { nativeLanguage: true } } } };
      };
    };
    exercises: { include: { exercise: true } };
    practiceAttempts: { include: { vocabularyItem: true } };
  };
}>;

@Injectable()
export class PracticeSessionsService {
  constructor(private readonly prisma: PrismaService) {}

  private async languagesFor(
    userId: string,
    languageEnrollmentId: string,
  ): Promise<LanguageContext> {
    const enrollment = await this.prisma.languageEnrollment.findUnique({
      where: { id: languageEnrollmentId },
      include: {
        language: true,
        user: { include: { profile: { include: { nativeLanguage: true } } } },
      },
    });
    if (!enrollment || enrollment.userId !== userId) {
      throw new NotFoundException('Language enrollment not found');
    }
    const native = enrollment.user.profile?.nativeLanguage;
    if (!native) {
      throw new BadRequestException(
        'Set your native language before practicing.',
      );
    }
    return {
      targetLanguageCode: enrollment.language.code,
      nativeLanguageCode: native.code,
    };
  }

  private async loadSession(
    userId: string,
    sessionId: string,
  ): Promise<SessionRecord> {
    const session = await this.prisma.practiceSession.findUnique({
      where: { id: sessionId },
      include: {
        languageEnrollment: {
          include: {
            language: true,
            user: {
              include: { profile: { include: { nativeLanguage: true } } },
            },
          },
        },
        exercises: {
          orderBy: { order: 'asc' },
          include: { exercise: true },
        },
        practiceAttempts: {
          orderBy: { createdAt: 'asc' },
          include: { vocabularyItem: true },
        },
      },
    });
    if (!session || session.languageEnrollment.userId !== userId) {
      throw new NotFoundException('Practice session not found');
    }
    return session;
  }

  // All of the learner's words in a language, with their categories: the pool that kinds of
  // question draw other words from (for example wrong options in multiple choice).
  private async loadBank(
    client: Prisma.TransactionClient,
    languageEnrollmentId: string,
  ): Promise<WordSnapshot[]> {
    const rows = await client.vocabularyItem.findMany({
      where: { languageEnrollmentId },
      select: {
        ...WORD_FIELDS,
        categories: { select: { categoryId: true } },
      },
    });
    return rows.map(({ categories, ...word }) => ({
      ...word,
      categoryIds: categories.map((c) => c.categoryId),
    }));
  }

  // Picks a kind of question that can be built for the word, at random among the allowed ones.
  private planQuestion(
    word: WordSnapshot,
    kinds: RuntimeQuestionType[],
    direction: 'BOTH' | 'WORD_TO_MEANING' | 'MEANING_TO_WORD',
    context: {
      bank: WordSnapshot[];
      languages: LanguageContext;
      // The session's other words not yet in a question, for kinds that cover several words.
      pool?: WordSnapshot[];
    },
  ): { kind: RuntimeQuestionType; stored: StoredQuestion } | null {
    for (const kind of shuffled(kinds)) {
      const stored = kind.generate({
        word,
        direction: pickDirection(direction),
        bank: context.bank,
        languages: context.languages,
        pool: context.pool,
      });
      if (stored) return { kind, stored };
    }
    return null;
  }

  async create(
    userId: string,
    dto: CreatePracticeSessionDto,
  ): Promise<SessionState> {
    const languages = await this.languagesFor(userId, dto.languageEnrollmentId);

    const kinds = QUESTION_TYPES.filter(
      (kind) => !dto.questionTypes || dto.questionTypes.includes(kind.type),
    );
    if (!kinds.length) {
      throw new BadRequestException(
        'None of those question types are available yet.',
      );
    }

    const filter = buildWordFilter(dto.languageEnrollmentId, {
      requestType: dto.requestType,
      categoryId: dto.categoryId,
      partOfSpeech: dto.partOfSpeech,
      vocabularyItemIds: dto.vocabularyItemIds,
    });
    const candidates = await this.prisma.vocabularyItem.findMany({
      where: filter,
      select: {
        ...WORD_FIELDS,
        proficiency: true,
        lastPracticedAt: true,
      },
    });
    if (!candidates.length) {
      throw new BadRequestException(
        'No words match what you chose to practice.',
      );
    }

    const chosenIds = selectWords(
      candidates,
      dto.questionCount ?? DEFAULT_SESSION_SIZE,
    );
    const bank = await this.loadBank(this.prisma, dto.languageEnrollmentId);
    const bankById = new Map(bank.map((word) => [word.id, word]));
    const direction = dto.direction ?? 'BOTH';
    // Shuffled so a session doesn't always open with the most overdue word. A question can cover
    // several words (matching takes a group), and those words are then used up.
    const unused = shuffled(chosenIds).flatMap((id) => {
      const word = bankById.get(id);
      return word ? [word] : [];
    });
    const planned: { kind: RuntimeQuestionType; stored: StoredQuestion }[] = [];
    while (unused.length) {
      const word = unused.shift()!;
      const plan = this.planQuestion(word, kinds, direction, {
        bank,
        languages,
        pool: unused,
      });
      if (!plan) continue;
      planned.push(plan);
      for (const id of plan.stored.wordIds) {
        const index = unused.findIndex((w) => w.id === id);
        if (index >= 0) unused.splice(index, 1);
      }
    }
    if (!planned.length) {
      throw new BadRequestException(
        'None of those words can be practiced with the chosen question types.',
      );
    }

    const session = await this.prisma.$transaction(async (tx) => {
      const created = await tx.practiceSession.create({
        data: {
          languageEnrollmentId: dto.languageEnrollmentId,
          requestType: dto.requestType,
          categoryId: dto.categoryId,
          partOfSpeech: dto.partOfSpeech,
        },
      });
      for (const [index, question] of planned.entries()) {
        const exercise = await tx.exercise.create({
          data: {
            exerciseType: question.kind.type,
            content: question.stored as unknown as Prisma.InputJsonValue,
            vocabularyItems: {
              create: question.stored.wordIds.map((vocabularyItemId) => ({
                vocabularyItemId,
              })),
            },
          },
        });
        await tx.practiceSessionExercise.create({
          data: {
            practiceSessionId: created.id,
            exerciseId: exercise.id,
            order: index + 1,
          },
        });
      }
      return created;
    });

    return this.get(userId, session.id);
  }

  async get(userId: string, sessionId: string): Promise<SessionState> {
    return this.toState(await this.loadSession(userId, sessionId));
  }

  private toState(session: SessionRecord): SessionState {
    const answeredIds = new Set(
      session.practiceAttempts.map((attempt) => attempt.exerciseId),
    );
    const total = session.exercises.length;
    const next = session.exercises.find(
      (link) => !answeredIds.has(link.exerciseId),
    );

    let current: QuestionView | null = null;
    if (session.status === 'IN_PROGRESS' && next) {
      const kind = getQuestionType(next.exercise.exerciseType);
      if (!kind) {
        throw new BadRequestException(
          `Unknown question type ${next.exercise.exerciseType}`,
        );
      }
      current = {
        exerciseId: next.exerciseId,
        type: next.exercise.exerciseType,
        position: next.order,
        content: kind.toClientView(
          next.exercise.content as unknown as StoredQuestion,
        ),
      };
    }

    return {
      id: session.id,
      status: session.status,
      requestType: session.requestType,
      targetLanguageCode: session.languageEnrollment.language.code,
      nativeLanguageCode:
        session.languageEnrollment.user.profile?.nativeLanguage.code ?? 'en',
      total,
      answered: session.exercises.filter((link) =>
        answeredIds.has(link.exerciseId),
      ).length,
      current,
      summary:
        session.status === 'COMPLETED'
          ? summarize(this.attemptRecords(session), total)
          : null,
    };
  }

  private attemptRecords(session: SessionRecord): AttemptRecord[] {
    return session.practiceAttempts.flatMap((attempt) => {
      const result = attempt.result as {
        verdict: AttemptRecord['verdict'];
        proficiencyBefore: number;
        proficiencyAfter: number;
      } | null;
      if (!result) return [];
      return [
        {
          vocabularyItemId: attempt.vocabularyItemId,
          targetTerm: attempt.vocabularyItem.targetTerm,
          nativeTerm: attempt.vocabularyItem.nativeTerm,
          verdict: result.verdict,
          proficiencyBefore: result.proficiencyBefore,
          proficiencyAfter: result.proficiencyAfter,
          bandBefore: proficiencyBand(result.proficiencyBefore),
          bandAfter: proficiencyBand(result.proficiencyAfter),
        },
      ];
    });
  }

  async submitAnswer(
    userId: string,
    sessionId: string,
    dto: SubmitAnswerDto,
  ): Promise<AnswerResult> {
    const session = await this.loadSession(userId, sessionId);
    if (session.status === 'COMPLETED') {
      throw new ConflictException('This practice session is finished.');
    }

    const answeredIds = new Set(
      session.practiceAttempts.map((attempt) => attempt.exerciseId),
    );
    if (answeredIds.has(dto.exerciseId)) {
      throw new ConflictException('That question was already answered.');
    }
    const currentLink = session.exercises.find(
      (link) => !answeredIds.has(link.exerciseId),
    );
    if (!currentLink || currentLink.exerciseId !== dto.exerciseId) {
      throw new BadRequestException('Answer the question the session is on.');
    }

    const exercise = currentLink.exercise;
    const kind = getQuestionType(exercise.exerciseType);
    if (!kind) {
      throw new BadRequestException(
        `Unknown question type ${exercise.exerciseType}`,
      );
    }
    const stored = exercise.content as unknown as StoredQuestion;
    const feedback = kind.feedback(stored);
    const languages: LanguageContext = {
      targetLanguageCode: session.languageEnrollment.language.code,
      nativeLanguageCode:
        session.languageEnrollment.user.profile?.nativeLanguage.code ?? 'en',
    };

    let marks: WordMark[];
    if (dto.giveUp) {
      const result =
        dto.giveUp === 'DONT_REMEMBER'
          ? dontRememberAnswer()
          : skippedQuestion();
      marks = stored.wordIds.map((vocabularyItemId) => ({
        ...result,
        vocabularyItemId,
        userAnswer:
          dto.giveUp === 'DONT_REMEMBER' ? "I don't remember" : 'skipped',
        expectedAnswer: feedback.correctAnswer,
      }));
    } else if (dto.answer) {
      marks = kind.mark({ stored, answer: dto.answer, languages });
    } else {
      throw new BadRequestException(
        'Send an "answer", or "giveUp" to skip or say you don\'t remember.',
      );
    }

    const now = new Date();
    const words = await this.prisma.$transaction(async (tx) => {
      const answered: AnsweredWord[] = [];
      for (const mark of marks) {
        const item = await tx.vocabularyItem.findUniqueOrThrow({
          where: { id: mark.vocabularyItemId },
          select: { proficiency: true },
        });
        const change = applyAnswer(
          item.proficiency,
          exercise.exerciseType,
          mark.outcome,
        );
        const counters = counterChange(mark.outcome);
        await tx.vocabularyItem.update({
          where: { id: mark.vocabularyItemId },
          data: {
            proficiency: change.after,
            correctCount: { increment: counters.correct },
            incorrectCount: { increment: counters.incorrect },
            // A skipped question isn't practice, so it doesn't count as seen.
            ...(mark.outcome === null ? {} : { lastPracticedAt: now }),
          },
        });
        await tx.practiceAttempt.create({
          data: {
            practiceSessionId: session.id,
            exerciseId: exercise.id,
            vocabularyItemId: mark.vocabularyItemId,
            userAnswer: mark.userAnswer,
            expectedAnswer: mark.expectedAnswer,
            isCorrect: mark.outcome === 1,
            mistakeType: mistakeTypeFor(mark.verdict),
            result: {
              verdict: mark.verdict,
              outcome: mark.outcome,
              nearMissReason: mark.nearMissReason,
              proficiencyBefore: change.before,
              proficiencyAfter: change.after,
            },
          },
        });
        answered.push({
          vocabularyItemId: mark.vocabularyItemId,
          verdict: mark.verdict,
          outcome: mark.outcome,
          nearMissReason: mark.nearMissReason,
          proficiencyBefore: change.before,
          proficiencyAfter: change.after,
          bandBefore: change.bandBefore,
          bandAfter: change.bandAfter,
          moved: change.moved,
        });

        // A word that was missed comes back later in the session.
        if (mark.outcome === 0) {
          await this.scheduleRetry(tx, {
            sessionId: session.id,
            languageEnrollmentId: session.languageEnrollmentId,
            currentOrder: currentLink.order,
            vocabularyItemId: mark.vocabularyItemId,
            languages,
            ...this.sessionSettings(session),
          });
        }
      }

      // Finished when nothing is left to answer.
      const remaining = await tx.practiceSessionExercise.count({
        where: {
          practiceSessionId: session.id,
          order: { gt: currentLink.order },
        },
      });
      if (remaining === 0) {
        await tx.practiceSession.update({
          where: { id: session.id },
          data: { status: 'COMPLETED', completedAt: now },
        });
      }
      return answered;
    });

    return {
      exerciseId: exercise.id,
      words,
      feedback,
      session: await this.get(userId, session.id),
    };
  }

  /**
   * Adds another question about a word the learner just missed, a few questions further on.
   * At most one retry per word per session, and never as the very next question.
   */
  private async scheduleRetry(
    tx: Prisma.TransactionClient,
    input: {
      sessionId: string;
      languageEnrollmentId: string;
      currentOrder: number;
      vocabularyItemId: string;
      languages: LanguageContext;
      kinds: RuntimeQuestionType[];
      direction: 'BOTH' | 'WORD_TO_MEANING' | 'MEANING_TO_WORD';
    },
  ): Promise<void> {
    const { sessionId, currentOrder, vocabularyItemId } = input;
    const timesAsked = await tx.practiceSessionExercise.count({
      where: {
        practiceSessionId: sessionId,
        exercise: { vocabularyItems: { some: { vocabularyItemId } } },
      },
    });
    if (timesAsked >= MAX_QUESTIONS_PER_WORD) return;

    const upcoming = await tx.practiceSessionExercise.findMany({
      where: { practiceSessionId: sessionId, order: { gt: currentOrder } },
      orderBy: { order: 'asc' },
      select: { order: true },
    });
    const gap = retryGap(upcoming.length);
    if (gap === null) return;

    const bank = await this.loadBank(tx, input.languageEnrollmentId);
    const word = bank.find((w) => w.id === vocabularyItemId);
    if (!word) return;
    const plan = this.planQuestion(word, input.kinds, input.direction, {
      bank,
      languages: input.languages,
    });
    if (!plan) return;

    const insertAfter = upcoming[gap - 1].order;
    await tx.practiceSessionExercise.updateMany({
      where: { practiceSessionId: sessionId, order: { gt: insertAfter } },
      data: { order: { increment: 1 } },
    });
    const exercise = await tx.exercise.create({
      data: {
        exerciseType: plan.kind.type,
        content: plan.stored as unknown as Prisma.InputJsonValue,
        vocabularyItems: { create: [{ vocabularyItemId }] },
      },
    });
    await tx.practiceSessionExercise.create({
      data: {
        practiceSessionId: sessionId,
        exerciseId: exercise.id,
        order: insertAfter + 1,
      },
    });
  }

  /**
   * The kinds of question and the direction this session was started with. They aren't stored,
   * so they are read back from the questions already in it: a session started with only
   * flashcards, or only word-to-meaning, keeps getting those when a retry is added.
   */
  private sessionSettings(session: SessionRecord): {
    kinds: RuntimeQuestionType[];
    direction: 'BOTH' | 'WORD_TO_MEANING' | 'MEANING_TO_WORD';
  } {
    const types = new Set(
      session.exercises.map((l) => l.exercise.exerciseType),
    );
    const kinds = QUESTION_TYPES.filter((kind) => types.has(kind.type));
    const directions = new Set(
      session.exercises.map(
        (l) => (l.exercise.content as unknown as StoredQuestion).direction,
      ),
    );
    return {
      kinds: kinds.length ? kinds : QUESTION_TYPES,
      direction: directions.size === 1 ? [...directions][0] : 'BOTH',
    };
  }

  // Ends the session early. Questions not answered are simply not scored.
  async finish(userId: string, sessionId: string): Promise<SessionState> {
    const session = await this.loadSession(userId, sessionId);
    if (session.status === 'IN_PROGRESS') {
      await this.prisma.practiceSession.update({
        where: { id: session.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      });
    }
    return this.get(userId, sessionId);
  }
}
