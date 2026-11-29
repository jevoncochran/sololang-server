import {
  applyAnswer,
  counterChange,
  exerciseWeight,
  flashcardOutcome,
  LEARNING_RATE,
  proficiencyBand,
  updateProficiency,
} from './proficiency-update';

describe('exerciseWeight', () => {
  it('weights harder question types more', () => {
    expect(exerciseWeight('TRANSLATION')).toBe(1.0);
    expect(exerciseWeight('FILL_IN_BLANK')).toBe(1.0);
    expect(exerciseWeight('MULTIPLE_CHOICE')).toBe(0.6);
    expect(exerciseWeight('MATCHING')).toBe(0.5);
    expect(exerciseWeight('FLASHCARD')).toBe(0.4);
  });

  it('has no weight yet for the AI-marked types', () => {
    expect(() => exerciseWeight('SENTENCE_CONSTRUCTION')).toThrow();
    expect(() => exerciseWeight('OPEN_ENDED_WRITING')).toThrow();
  });
});

describe('updateProficiency', () => {
  it('moves a fraction of the way towards the outcome', () => {
    expect(LEARNING_RATE).toBe(0.3);
    expect(updateProficiency(0, 1, 1)).toBeCloseTo(0.3);
    expect(updateProficiency(0.5, 1, 1)).toBeCloseTo(0.65);
    expect(updateProficiency(0.8, 1, 0)).toBeCloseTo(0.56);
  });

  it('moves less for question types with a smaller weight', () => {
    expect(updateProficiency(0.5, 0.6, 1)).toBeCloseTo(0.59);
    expect(updateProficiency(0, 0.4, 1)).toBeCloseTo(0.12);
  });

  it('treats a near miss as halfway', () => {
    expect(updateProficiency(0.5, 1, 0.5)).toBeCloseTo(0.5);
    expect(updateProficiency(0.8, 1, 0.5)).toBeCloseTo(0.71);
    expect(updateProficiency(0.2, 1, 0.5)).toBeCloseTo(0.29);
  });

  it('never leaves the range 0 to 1', () => {
    expect(updateProficiency(1, 1, 1)).toBe(1);
    expect(updateProficiency(0, 1, 0)).toBe(0);
    expect(updateProficiency(0.99, 1, 1)).toBeLessThanOrEqual(1);
  });

  it('approaches but does not jump to the ends', () => {
    let value = 0;
    for (let i = 0; i < 5; i++) value = updateProficiency(value, 1, 1);
    expect(value).toBeGreaterThan(0.7);
    expect(value).toBeLessThan(1);
  });
});

describe('proficiencyBand', () => {
  it('uses the same cut-offs as the rest of the app', () => {
    expect(proficiencyBand(0)).toBe('RED');
    expect(proficiencyBand(0.399)).toBe('RED');
    expect(proficiencyBand(0.4)).toBe('YELLOW');
    expect(proficiencyBand(0.749)).toBe('YELLOW');
    expect(proficiencyBand(0.75)).toBe('GREEN');
    expect(proficiencyBand(1)).toBe('GREEN');
  });
});

describe('applyAnswer', () => {
  it('reports a word moving up a color', () => {
    const change = applyAnswer(0.35, 'TRANSLATION', 1);
    expect(change.after).toBeCloseTo(0.545);
    expect(change).toMatchObject({
      bandBefore: 'RED',
      bandAfter: 'YELLOW',
      moved: 'UP',
    });
  });

  it('reports a word moving down a color', () => {
    const change = applyAnswer(0.45, 'TRANSLATION', 0);
    expect(change).toMatchObject({
      bandBefore: 'YELLOW',
      bandAfter: 'RED',
      moved: 'DOWN',
    });
  });

  it('reports no move when the color stays', () => {
    const change = applyAnswer(0.5, 'MULTIPLE_CHOICE', 1);
    expect(change.moved).toBe('SAME');
    expect(change.bandAfter).toBe('YELLOW');
  });

  it('leaves the word exactly as it was when there is nothing to score', () => {
    const change = applyAnswer(0.5, 'TRANSLATION', null);
    expect(change).toMatchObject({
      before: 0.5,
      after: 0.5,
      bandBefore: 'YELLOW',
      bandAfter: 'YELLOW',
      moved: 'SAME',
    });
  });

  it('applies the weight of the question type', () => {
    expect(applyAnswer(0, 'FLASHCARD', 1).after).toBeCloseTo(0.12);
    expect(applyAnswer(0, 'TRANSLATION', 1).after).toBeCloseTo(0.3);
  });
});

describe('flashcardOutcome', () => {
  it("turns the learner's own rating into an outcome", () => {
    expect(flashcardOutcome('KNEW_IT')).toBe(1);
    expect(flashcardOutcome('ALMOST')).toBe(0.5);
    expect(flashcardOutcome("DIDN'T_KNOW")).toBe(0);
  });
});

describe('counterChange', () => {
  it('counts right and wrong, and a near miss as neither', () => {
    expect(counterChange(1)).toEqual({ correct: 1, incorrect: 0 });
    expect(counterChange(0)).toEqual({ correct: 0, incorrect: 1 });
    expect(counterChange(0.5)).toEqual({ correct: 0, incorrect: 0 });
  });

  it('leaves the counters alone for a skipped question', () => {
    expect(counterChange(null)).toEqual({ correct: 0, incorrect: 0 });
  });
});
