-- CreateEnum
CREATE TYPE "VocabularyItemFormKind" AS ENUM ('PLURAL');

-- CreateTable
CREATE TABLE "VocabularyItemForm" (
    "id" TEXT NOT NULL,
    "vocabularyItemId" TEXT NOT NULL,
    "kind" "VocabularyItemFormKind" NOT NULL,
    "term" TEXT NOT NULL,
    "transliteration" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VocabularyItemForm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VocabularyItemForm_vocabularyItemId_kind_key" ON "VocabularyItemForm"("vocabularyItemId", "kind");

-- AddForeignKey
ALTER TABLE "VocabularyItemForm" ADD CONSTRAINT "VocabularyItemForm_vocabularyItemId_fkey" FOREIGN KEY ("vocabularyItemId") REFERENCES "VocabularyItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
