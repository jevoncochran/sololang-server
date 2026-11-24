/*
  Warnings:

  - You are about to drop the column `term` on the `VocabularyItem` table. All the data in the column will be lost.
  - You are about to drop the column `translation` on the `VocabularyItem` table. All the data in the column will be lost.
  - Added the required column `nativeTerm` to the `VocabularyItem` table without a default value. This is not possible if the table is not empty.
  - Added the required column `targetTerm` to the `VocabularyItem` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "VocabularyItem" DROP COLUMN "term",
DROP COLUMN "translation",
ADD COLUMN     "nativeTerm" TEXT NOT NULL,
ADD COLUMN     "targetTerm" TEXT NOT NULL;
