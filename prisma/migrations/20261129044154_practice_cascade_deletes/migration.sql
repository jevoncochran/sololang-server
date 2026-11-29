-- DropForeignKey
ALTER TABLE "PracticeAttempt" DROP CONSTRAINT "PracticeAttempt_exerciseId_fkey";

-- DropForeignKey
ALTER TABLE "PracticeAttempt" DROP CONSTRAINT "PracticeAttempt_practiceSessionId_fkey";

-- DropForeignKey
ALTER TABLE "PracticeAttempt" DROP CONSTRAINT "PracticeAttempt_vocabularyItemId_fkey";

-- DropForeignKey
ALTER TABLE "PracticeSessionExercise" DROP CONSTRAINT "PracticeSessionExercise_exerciseId_fkey";

-- AddForeignKey
ALTER TABLE "PracticeSessionExercise" ADD CONSTRAINT "PracticeSessionExercise_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeAttempt" ADD CONSTRAINT "PracticeAttempt_practiceSessionId_fkey" FOREIGN KEY ("practiceSessionId") REFERENCES "PracticeSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeAttempt" ADD CONSTRAINT "PracticeAttempt_exerciseId_fkey" FOREIGN KEY ("exerciseId") REFERENCES "Exercise"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeAttempt" ADD CONSTRAINT "PracticeAttempt_vocabularyItemId_fkey" FOREIGN KEY ("vocabularyItemId") REFERENCES "VocabularyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
