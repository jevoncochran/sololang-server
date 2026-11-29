// Code points are written as hex numbers on purpose. Raw Arabic marks in a regex are invisible
// and easy to break, and \u escapes were being rewritten into raw characters on save.
type CodePointRange = [from: number, to: number];

function charClass(ranges: CodePointRange[]): RegExp {
  const body = ranges
    .map(([from, to]) =>
      from === to
        ? String.fromCodePoint(from)
        : `${String.fromCodePoint(from)}-${String.fromCodePoint(to)}`,
    )
    .join('');
  return new RegExp(`[${body}]`, 'g');
}

// Arabic vowel marks (U+0610-061A, U+064B-065F, U+0670), Quranic annotation marks
// (U+06D6-06ED), and tatweel, the elongation stroke (U+0640).
const ARABIC_MARKS = charClass([
  [0x0610, 0x061a],
  [0x064b, 0x065f],
  [0x0670, 0x0670],
  [0x06d6, 0x06ed],
  [0x0640, 0x0640],
]);

// Alef with madda (U+0622), hamza above (U+0623), hamza below (U+0625), and wasla (U+0671)
// all become a plain alef (U+0627).
const ALEF_VARIANTS = charClass([
  [0x0622, 0x0623],
  [0x0625, 0x0625],
  [0x0671, 0x0671],
]);
const ALEF = String.fromCodePoint(0x0627);

// Letters that look identical to Arabic ones but belong to Persian/Urdu keyboards.
const LOOKALIKES = new Map<string, string>([
  [String.fromCodePoint(0x06cc), String.fromCodePoint(0x064a)], // Persian ye -> Arabic ya
  [String.fromCodePoint(0x0649), String.fromCodePoint(0x064a)], // alef maqsura -> ya
  [String.fromCodePoint(0x06a9), String.fromCodePoint(0x0643)], // Persian kaf -> Arabic kaf
]);
const LOOKALIKE_LETTERS = charClass([
  [0x06cc, 0x06cc],
  [0x0649, 0x0649],
  [0x06a9, 0x06a9],
]);

/**
 * A comparison key for a term, so spelling variants compare equal: Arabic vowel marks and
 * tatweel are dropped, alef forms and look-alike letters are unified, and case and spacing are
 * folded. It mirrors normalize_arabic in sololang-ai (plus case/spacing). It is only for
 * comparing; never store or show the result.
 */
export function normalizeTerm(text: string): string {
  return text
    .normalize('NFC')
    .replace(ARABIC_MARKS, '')
    .replace(ALEF_VARIANTS, ALEF)
    .replace(LOOKALIKE_LETTERS, (letter) => LOOKALIKES.get(letter) ?? letter)
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
