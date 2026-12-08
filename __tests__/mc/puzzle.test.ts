import {FeedError} from '../../src/nyt/mini';
import {enumeration, MC_MAX_LETTERS, parseMcFeed} from '../../src/mc/puzzle';
import {MC_DATE, MC_FEED, MC_SECRETS} from '../helpers/mc';

const feed = (extra: Record<string, unknown>) => ({...MC_FEED, ...extra});

describe('parsing a Minute Cryptic feed', () => {
  it('takes the clue, words, answer, hints and par', () => {
    const p = parseMcFeed(MC_FEED);
    expect(p.id).toBe(`mc-${MC_DATE}`);
    expect(p.date).toBe(MC_DATE);
    expect(p.clue).toBe('Invented clue about nothing');
    expect(p.words).toEqual([3, 3]);
    expect(p.answer).toBe('PENNIB');
    expect(p.revealOrder).toEqual([5, 0, 3, 1, 4, 2]);
    expect(p.hints.map(h => h.type)).toEqual([
      'definition',
      'wordplay',
      'answer',
    ]);
    expect(p.hints[1].ranges).toEqual([
      [9, 13],
      [14, 19],
    ]);
    expect(p.par).toBe(2);
    expect(p.setter).toBe('Made-Up Setter');
    expect(enumeration(p.words)).toBe('(3,3)');
  });

  it('takes a date with a time after it', () => {
    expect(parseMcFeed(feed({date: `${MC_DATE}T00:00:00Z`})).date).toBe(
      MC_DATE,
    );
  });

  it("falls back when the word lengths or reveal order don't fit", () => {
    expect(parseMcFeed(feed({config: [2, 3]})).words).toEqual([6]);
    expect(parseMcFeed(feed({config: [3, 0, 3]})).words).toEqual([6]);
    expect(parseMcFeed(feed({config: undefined})).words).toEqual([6]);
    expect(
      parseMcFeed(feed({letterRevealOrder: [0, 0, 1, 2, 3, 4]})).revealOrder,
    ).toEqual([0, 1, 2, 3, 4, 5]);
    const off = parseMcFeed(feed({letterRevealOrder: [0, 1, 2, 3, 4, 6]}));
    expect(off.revealOrder).toEqual([0, 1, 2, 3, 4, 5]);
    expect(off.revealOrderFrom).toBeNull();
  });

  it('takes a reveal order counted from 0 or from 1', () => {
    expect(parseMcFeed(MC_FEED).revealOrderFrom).toBe(0);
    const fromOne = parseMcFeed(feed({letterRevealOrder: [6, 1, 4, 2, 5, 3]}));
    expect(fromOne.revealOrder).toEqual([5, 0, 3, 1, 4, 2]);
    expect(fromOne.revealOrderFrom).toBe(1);
  });

  it('drops empty hints and ranges outside the clue', () => {
    const p = parseMcFeed(
      feed({
        hints: [
          {text: '  ', type: 'x', highlighting: []},
          {
            text: 'Kept.',
            type: 7,
            highlighting: [[5, 3], [0, 99], [-1, 2], [0, 4], 'x'],
          },
        ],
        par: 'two',
        setterName: undefined,
      }),
    );
    expect(p.hints).toEqual([{text: 'Kept.', type: '', ranges: [[0, 4]]}]);
    expect(p.par).toBeNull();
    expect(p.setter).toBe('');
  });

  it.each([
    ['not an object', []],
    ['no date', feed({date: 'today'})],
    ['no clue', feed({clue: []})],
    ['clue part without text', feed({clue: [{text: 'a'}, {type: null}]})],
    ['no answer', feed({answer: '  '})],
  ])('refuses a feed with %s, naming no content', (why, json) => {
    expect(() => parseMcFeed(json)).toThrow(FeedError);
    try {
      parseMcFeed(json);
    } catch (e) {
      expect((e as Error).message).toBe(why);
      for (const s of MC_SECRETS) {
        expect((e as Error).message).not.toContain(s);
      }
    }
  });

  it('refuses an answer too long for one row', () => {
    expect(() =>
      parseMcFeed(feed({answer: 'A'.repeat(MC_MAX_LETTERS + 1), config: []})),
    ).toThrow(`answer of ${MC_MAX_LETTERS + 1} letters`);
  });
});
