import {
  endFits,
  endMode,
  hintPrompt,
  markClue,
  sansBold,
} from '../../src/mc/hint';
import {parseMcFeed} from '../../src/mc/puzzle';
import {MC_FEED} from '../helpers/mc';

const CLUE = 'Invented clue about nothing';

describe('marking a hint in the clue', () => {
  it('reads a range end as the character after when that ends words', () => {
    expect(endFits(CLUE, [[0, 8]])).toEqual({exclusive: 1, inclusive: 0});
    expect(endMode(CLUE, [[0, 8]])).toBe('exclusive');
    expect(markClue(CLUE, [[0, 8]])).toBe(
      `${sansBold('Invented')} clue about nothing`,
    );
  });

  it('reads it as the last character when that ends words instead', () => {
    expect(endFits(CLUE, [[0, 7]])).toEqual({exclusive: 0, inclusive: 1});
    expect(endMode(CLUE, [[0, 7]])).toBe('inclusive');
    expect(markClue(CLUE, [[0, 7]])).toBe(
      `${sansBold('Invented')} clue about nothing`,
    );
  });

  it('counts each range, and a tie reads exclusive', () => {
    expect(
      endFits(CLUE, [
        [9, 13],
        [14, 18],
      ]),
    ).toEqual({exclusive: 1, inclusive: 1});
    expect(endMode(CLUE, [])).toBe('exclusive');
    expect(markClue(CLUE, [])).toBe(CLUE);
    // The last word: its end is the clue's end either way.
    expect(endFits(CLUE, [[20, 27]])).toEqual({exclusive: 1, inclusive: 0});
    expect(markClue(CLUE, [[20, 26]], 'inclusive')).toBe(
      `Invented clue about ${sansBold('nothing')}`,
    );
  });

  it('builds the dialog: which hint, the marked clue, the hint', () => {
    const p = parseMcFeed(MC_FEED);
    expect(hintPrompt(p, 2)).toBe(
      [
        'Hint 2 of 3 · Wordplay',
        '',
        `Invented ${sansBold('clue')} ${sansBold('about')} nothing (3,3)`,
        '',
        'Second made-up hint.',
      ].join('\n'),
    );
    const untyped = {...p, hints: [{text: 'Plain.', type: '', ranges: []}]};
    expect(hintPrompt(untyped, 1).split('\n')[0]).toBe('Hint 1 of 1');
  });
});
