/**
 * The one place a category name's spelling is decided: tidy spacing and all lowercase.
 * Every path that creates or looks up a category by name (manual, CSV import, photo import,
 * default categories) goes through this, so the same category is never stored twice in different
 * capitals. Scripts without letter case (Arabic, Chinese, ...) are unaffected by lowercasing.
 */
export function normalizeCategoryName(name: string): string {
  return name
    .normalize('NFC')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
