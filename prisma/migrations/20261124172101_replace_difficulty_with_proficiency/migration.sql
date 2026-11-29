/*
  Warnings:

  - You are about to drop the column `difficulty` on the `VocabularyItem` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "VocabularyItem" DROP COLUMN "difficulty",
ADD COLUMN     "proficiency" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- DropEnum
DROP TYPE "Difficulty";
