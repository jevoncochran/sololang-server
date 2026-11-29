-- CreateEnum
CREATE TYPE "VocabularyItemSource" AS ENUM ('MANUAL', 'IMPORT', 'PHOTO');

-- AlterTable
ALTER TABLE "VocabularyItem" ADD COLUMN     "promptVersion" TEXT,
ADD COLUMN     "source" "VocabularyItemSource" NOT NULL DEFAULT 'MANUAL';
