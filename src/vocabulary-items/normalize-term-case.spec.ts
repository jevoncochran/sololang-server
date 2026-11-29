import { PartOfSpeech } from '../../generated/prisma/enums';
import { normalizeTermCase } from './normalize-term-case';

const norm = (text: string, partOfSpeech?: PartOfSpeech, languageCode = 'en') =>
  normalizeTermCase(text, { languageCode, partOfSpeech });

describe('words (any part of speech but phrase) are lowercase', () => {
  it('lowercases a word typed or scanned in capitals', () => {
    expect(norm('LAKE', 'NOUN')).toBe('lake');
    expect(norm('LAKE')).toBe('lake');
  });

  it('lowercases a word with a capital first letter', () => {
    expect(norm('Lake', 'NOUN')).toBe('lake');
    expect(norm('Kwaheri', 'NOUN', 'sw')).toBe('kwaheri');
  });

  it('leaves a lowercase word alone', () => {
    expect(norm('lake', 'NOUN')).toBe('lake');
  });

  it('tidies the spacing', () => {
    expect(norm('  LAKE ', 'NOUN')).toBe('lake');
  });

  it('keeps a word lowercase even when it has several words', () => {
    expect(norm('TO EAT', 'VERB')).toBe('to eat');
    expect(norm('To Eat', 'VERB')).toBe('to eat');
    expect(norm('ICE CREAM', 'NOUN')).toBe('ice cream');
    expect(norm('The Lake', 'NOUN')).toBe('the lake');
  });

  it('applies to every part of speech except phrase', () => {
    for (const pos of [
      'NOUN',
      'VERB',
      'ADJECTIVE',
      'ADVERB',
      'PRONOUN',
      'PREPOSITION',
      'CONJUNCTION',
    ] as const) {
      expect(norm('Word', pos)).toBe('word');
    }
  });
});

describe('phrases and expressions start with a capital', () => {
  it('capitalizes a phrase typed in lowercase', () => {
    expect(norm('nice to meet you', 'PHRASE')).toBe('Nice to meet you');
    expect(norm('habari ya jioni', 'PHRASE', 'sw')).toBe('Habari ya jioni');
  });

  it('capitalizes a single-word phrase, like a greeting', () => {
    expect(norm('goodbye', 'PHRASE')).toBe('Goodbye');
    expect(norm('KWAHERI', 'PHRASE', 'sw')).toBe('Kwaheri');
    expect(norm('asante', 'PHRASE', 'sw')).toBe('Asante');
  });

  it('leaves a properly capitalized phrase alone', () => {
    expect(norm('Where are you from?', 'PHRASE')).toBe('Where are you from?');
    expect(norm('Nice to meet you', 'PHRASE')).toBe('Nice to meet you');
  });

  it('turns a shouted phrase into a normal one', () => {
    expect(norm('WHERE ARE YOU FROM?', 'PHRASE')).toBe('Where are you from?');
    expect(norm('NICE TO MEET YOU', 'PHRASE')).toBe('Nice to meet you');
  });

  it('keeps a name inside a phrase', () => {
    expect(norm('my name is Jevon', 'PHRASE')).toBe('My name is Jevon');
  });

  it('keeps the rest of a phrase that already has its capital', () => {
    expect(norm('Hi / Hello (formal)', 'PHRASE')).toBe('Hi / Hello (formal)');
  });

  it('keeps a placeholder blank', () => {
    expect(norm('jina langu ni...', 'PHRASE', 'sw')).toBe('Jina langu ni...');
  });

  it('capitalizes after opening punctuation', () => {
    expect(norm('¿dónde estás?', 'PHRASE', 'es')).toBe('¿Dónde estás?');
  });
});

describe('anything that ends like a sentence is an expression', () => {
  it('capitalizes whatever its part of speech', () => {
    expect(norm('where are you from?', 'OTHER')).toBe('Where are you from?');
    expect(norm('FINE.', 'ADJECTIVE')).toBe('Fine.');
    expect(norm('nzuri.', 'ADJECTIVE', 'sw')).toBe('Nzuri.');
    expect(norm('HABARI!', 'NOUN', 'sw')).toBe('Habari!');
  });

  it('sees through a closing quote or bracket', () => {
    expect(norm('what a day!"', 'NOUN')).toBe('What a day!"');
    expect(norm('really? (informal)', 'NOUN')).toBe('really? (informal)');
  });
});

describe('with no part of speech, or "other", the length decides', () => {
  it('lowercases one word', () => {
    expect(norm('LAKE')).toBe('lake');
    expect(norm('LAKE', 'OTHER')).toBe('lake');
  });

  it('capitalizes more than one word', () => {
    expect(norm('nice to meet you')).toBe('Nice to meet you');
    expect(norm('nice to meet you', 'OTHER')).toBe('Nice to meet you');
  });

  it('counts two words even with a slash between them', () => {
    expect(norm('hi / hello')).toBe('Hi / hello');
  });
});

describe('writing without case is left alone', () => {
  it('leaves Arabic as it is', () => {
    expect(norm('مطبخ', 'NOUN', 'ar')).toBe('مطبخ');
    expect(norm('  صحراء  ', 'NOUN', 'ar')).toBe('صحراء');
    expect(norm('في الغابة أشجار', 'PHRASE', 'ar')).toBe('في الغابة أشجار');
    expect(norm('أين أنت؟', 'PHRASE', 'ar')).toBe('أين أنت؟');
  });

  it('leaves numbers and symbols alone', () => {
    expect(norm('24', 'NOUN')).toBe('24');
    expect(norm('...', 'PHRASE')).toBe('...');
  });
});

describe('languages that capitalize nouns', () => {
  const de = (text: string, partOfSpeech?: PartOfSpeech) =>
    norm(text, partOfSpeech, 'de');

  it('gives a single German noun a capital, however it was written', () => {
    expect(de('tal', 'NOUN')).toBe('Tal');
    expect(de('TAL', 'NOUN')).toBe('Tal');
    expect(de('Tal', 'NOUN')).toBe('Tal');
  });

  it('lowercases a German word that is not a noun', () => {
    expect(de('Gehen', 'VERB')).toBe('gehen');
    expect(de('GEHEN', 'VERB')).toBe('gehen');
  });

  it('leaves a German noun with an article as written, since the nouns cannot be told apart', () => {
    expect(de('die Straße', 'NOUN')).toBe('die Straße');
    expect(de('der große Baum', 'NOUN')).toBe('der große Baum');
  });

  it('sentence-cases a German noun with an article that was typed in capitals', () => {
    expect(de('DIE STRASSE', 'NOUN')).toBe('Die strasse');
  });

  it('does not capitalize a noun in other languages', () => {
    expect(norm('Valley', 'NOUN')).toBe('valley');
  });

  it('works for a regional German code', () => {
    expect(norm('tal', 'NOUN', 'de-AT')).toBe('Tal');
  });

  it('still capitalizes a German phrase', () => {
    expect(de('wie geht es dir', 'PHRASE')).toBe('Wie geht es dir');
  });
});

describe('language-specific letters', () => {
  it('lowercases a Turkish capital I correctly', () => {
    expect(norm('ISIK', 'NOUN', 'tr')).toBe('ısık');
  });

  it('falls back to the standard rule for a code the platform does not know', () => {
    expect(norm('LAKE', 'NOUN', 'zzzz-not-a-locale')).toBe('lake');
    expect(norm('LAKE', 'NOUN', '')).toBe('lake');
  });
});
