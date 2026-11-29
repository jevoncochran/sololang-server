import { BadRequestException } from '@nestjs/common';
import { flashcardQuestionType } from './flashcard';
import { getQuestionType, QUESTION_TYPES } from './index';
import type { LanguageContext, WordSnapshot } from './question-type';

const word: WordSnapshot = {
  id: 'w1',
  targetTerm: 'asante',
  nativeTerm: 'thank you',
  transliteration: null,
  exampleSentence: 'Asante sana.',
  exampleTranslation: 'Thank you very much.',
  partOfSpeech: 'PHRASE',
  categoryIds: [],
};
const languages: LanguageContext = {
  targetLanguageCode: 'sw',
  nativeLanguageCode: 'en',
};

const wordToMeaning = flashcardQuestionType.generate({
  word,
  direction: 'WORD_TO_MEANING',
  bank: [],
  languages,
})!;
const meaningToWord = flashcardQuestionType.generate({
  word,
  direction: 'MEANING_TO_WORD',
  bank: [],
  languages,
})!;

describe('flashcard', () => {
  it('shows the word and hides the meaning, or the other way round', () => {
    expect(wordToMeaning).toMatchObject({
      direction: 'WORD_TO_MEANING',
      wordIds: ['w1'],
      data: { front: 'asante', back: 'thank you' },
    });
    expect(meaningToWord.data).toMatchObject({
      front: 'thank you',
      back: 'asante',
    });
  });

  it('is shown with both sides and the ratings, since the learner marks themselves', () => {
    expect(flashcardQuestionType.toClientView(wordToMeaning)).toMatchObject({
      front: 'asante',
      back: 'thank you',
      exampleSentence: 'Asante sana.',
      ratings: ['KNEW_IT', 'ALMOST', "DIDN'T_KNOW"],
    });
  });

  it('marks the rating the learner gave', () => {
    const mark = (rating: string) =>
      flashcardQuestionType.mark({
        stored: wordToMeaning,
        answer: { rating },
        languages,
      })[0];

    expect(mark('KNEW_IT')).toMatchObject({
      vocabularyItemId: 'w1',
      verdict: 'CORRECT',
      outcome: 1,
      userAnswer: 'KNEW_IT',
      expectedAnswer: 'thank you',
    });
    expect(mark('ALMOST')).toMatchObject({
      verdict: 'NEAR_MISS',
      outcome: 0.5,
    });
    expect(mark("DIDN'T_KNOW")).toMatchObject({
      verdict: 'INCORRECT',
      outcome: 0,
    });
  });

  it('rejects an answer that is not a rating', () => {
    const mark = (answer: unknown) => () =>
      flashcardQuestionType.mark({ stored: wordToMeaning, answer, languages });
    expect(mark({ rating: 'GREAT' })).toThrow(BadRequestException);
    expect(mark({})).toThrow(BadRequestException);
    expect(mark('KNEW_IT')).toThrow(BadRequestException);
    expect(mark(null)).toThrow(BadRequestException);
    expect(mark([])).toThrow(BadRequestException);
  });

  it('gives the right answer and the example as feedback', () => {
    expect(flashcardQuestionType.feedback(meaningToWord)).toEqual({
      correctAnswer: 'asante',
      exampleSentence: 'Asante sana.',
      exampleTranslation: 'Thank you very much.',
    });
  });
});

describe('question type registry', () => {
  it('has flashcards, multiple choice, typed answers and matching so far', () => {
    expect(QUESTION_TYPES.map((kind) => kind.type)).toEqual([
      'FLASHCARD',
      'MULTIPLE_CHOICE',
      'TRANSLATION',
      'MATCHING',
    ]);
  });

  it('finds a kind by its type, and reports one that is not built yet', () => {
    expect(getQuestionType('FLASHCARD')).toBeDefined();
    expect(getQuestionType('MULTIPLE_CHOICE')).toBeDefined();
    expect(getQuestionType('MATCHING')).toBeDefined();
    expect(getQuestionType('FILL_IN_BLANK')).toBeUndefined();
  });
});
