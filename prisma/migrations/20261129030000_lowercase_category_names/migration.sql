-- Category names are always lowercase with tidy spacing (see normalizeCategoryName in the
-- server). This brings existing categories in line.
--
-- If a user already has two categories whose names become identical ("Food" and "food", say),
-- the oldest is kept, everything that pointed at the others is moved onto it, and the others
-- are deleted. Nothing else about vocabulary items changes.

CREATE TEMP TABLE "_category_merge" AS
SELECT
  "id",
  first_value("id") OVER (
    PARTITION BY "userId", lower(btrim(regexp_replace(normalize("name", NFC), '\s+', ' ', 'g')))
    ORDER BY "createdAt", "id"
  ) AS "keeperId",
  lower(btrim(regexp_replace(normalize("name", NFC), '\s+', ' ', 'g'))) AS "newName"
FROM "Category";

-- Words linked to a duplicate become linked to the category being kept.
INSERT INTO "VocabularyItemCategory" ("vocabularyItemId", "categoryId")
SELECT DISTINCT l."vocabularyItemId", m."keeperId"
FROM "VocabularyItemCategory" l
JOIN "_category_merge" m ON m."id" = l."categoryId"
WHERE m."id" <> m."keeperId"
ON CONFLICT DO NOTHING;

-- Practice sessions that used a duplicate now use the kept category.
UPDATE "PracticeSession" s
SET "categoryId" = m."keeperId"
FROM "_category_merge" m
WHERE s."categoryId" = m."id" AND m."id" <> m."keeperId";

-- Delete the duplicates (their old links go with them).
DELETE FROM "Category" c
USING "_category_merge" m
WHERE c."id" = m."id" AND m."id" <> m."keeperId";

-- Rename what is left.
UPDATE "Category" c
SET "name" = m."newName", "updatedAt" = now()
FROM "_category_merge" m
WHERE c."id" = m."id" AND c."name" <> m."newName";

DROP TABLE "_category_merge";
