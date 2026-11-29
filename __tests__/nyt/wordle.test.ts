import {FeedError} from '../../src/nyt/mini';
import {parseWordleFeed} from '../../src/nyt/wordle';

// Invented values; not NYT data.
const FEED = {
  id: 7,
  solution: 'glyph',
  print_date: '2026-11-27',
  days_since_launch: 9,
  editor: 'Invented Editor',
};

describe('parseWordleFeed', () => {
  it('reads the date and the answer (upper case) and the number', () => {
    expect(parseWordleFeed(FEED)).toEqual({
      id: 'wordle-2026-11-27',
      date: '2026-11-27',
      answer: 'GLYPH',
      number: 9,
    });
  });

  it('has no number if none is given', () => {
    expect(
      parseWordleFeed({...FEED, days_since_launch: undefined}).number,
    ).toBeNull();
  });

  it.each([
    ['not an object', null],
    ['a list', [FEED]],
    ['no date', {...FEED, print_date: undefined}],
    ['a bad date', {...FEED, print_date: '27/11/2026'}],
    ['no solution', {...FEED, solution: undefined}],
    ['four letters', {...FEED, solution: 'glyp'}],
    ['six letters', {...FEED, solution: 'glyphs'}],
    ['not letters', {...FEED, solution: 'gl4ph'}],
  ])('refuses %s, without the answer in the message', (_, json) => {
    let err: unknown;
    try {
      parseWordleFeed(json);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(FeedError);
    expect((err as FeedError).problem).toBe('shape');
    expect((err as Error).message.toLowerCase()).not.toMatch(/gl.?.?p/);
  });
});
