import {buildGridPuzzle, type GridPuzzleDef} from '../../src/model/grid';
import {
  cleanClue,
  FeedError,
  longDate,
  parseMiniFeed,
} from '../../src/nyt/mini';
import {SAMPLE_MINI} from '../../src/puzzles/sample';
import {feedFrom} from '../helpers/feed';

// Our own sample (original grid and clues), as a feed.
const SAMPLE_DEF: GridPuzzleDef = {
  id: 'x',
  title: 'x',
  byline: 'x',
  rows: ['SPAS#', 'TILES', 'ALIVE', 'TOKEN', '#TENT'],
  across: Object.fromEntries(
    SAMPLE_MINI.entries
      .filter(e => e.direction === 'across')
      .map(e => [e.number, e.clue]),
  ),
  down: Object.fromEntries(
    SAMPLE_MINI.entries
      .filter(e => e.direction === 'down')
      .map(e => [e.number, e.clue]),
  ),
};

describe('parseMiniFeed', () => {
  it('turns a feed into the same puzzle', () => {
    const def = parseMiniFeed(feedFrom(SAMPLE_DEF));
    expect(def.id).toBe('nyt-2026-11-29');
    expect(def.title).toBe('The Mini · Sunday, November 29, 2026');
    expect(def.byline).toBe('Invented Constructor');
    expect(def.rows).toEqual(SAMPLE_DEF.rows);
    expect(def.across).toEqual(SAMPLE_DEF.across);
    expect(def.down).toEqual(SAMPLE_DEF.down);
    const p = buildGridPuzzle(def);
    expect(p.entries.map(e => e.answer)).toEqual(
      SAMPLE_MINI.entries.map(e => e.answer),
    );
  });

  it('handles other sizes', () => {
    const small: GridPuzzleDef = {
      id: 'x',
      title: 'x',
      byline: 'x',
      rows: ['CAT', 'ARE', 'TEN'],
      across: {1: 'Pet that purrs', 4: 'Exist', 5: 'Ten'},
      down: {1: 'Pet', 2: 'Region', 3: 'Spelled-out 10'},
    };
    const def = parseMiniFeed(feedFrom(small));
    expect(def.rows).toEqual(['CAT', 'ARE', 'TEN']);
    expect(Object.keys(def.down)).toEqual(['1', '2', '3']);
  });

  it('reads circled (type 2) and grey (type 3) squares (owner, build 1112)', () => {
    const marked: GridPuzzleDef = {
      id: 'x',
      title: 'x',
      byline: 'x',
      rows: ['CAT', 'ARE', 'TEN'],
      across: {1: 'Pet that purrs', 4: 'Exist', 5: 'Ten'},
      down: {1: 'Pet', 2: 'Region', 3: 'Spelled-out 10'},
      circled: ['0-0', '1-1', '2-2'],
      shaded: ['0-2'],
    };
    const def = parseMiniFeed(feedFrom(marked));
    expect(def.circled).toEqual(['0-0', '1-1', '2-2']);
    expect(def.shaded).toEqual(['0-2']);
    const p = buildGridPuzzle(def);
    expect(p.circled).toEqual(['0-0', '1-1', '2-2']);
    expect(p.shaded).toEqual(['0-2']);
  });

  it('leaves plain squares and other types unmarked', () => {
    const feed = feedFrom({
      id: 'x',
      title: 'x',
      byline: 'x',
      rows: ['CAT', 'ARE', 'TEN'],
      across: {1: 'Pet that purrs', 4: 'Exist', 5: 'Ten'},
      down: {1: 'Pet', 2: 'Region', 3: 'Spelled-out 10'},
    });
    feed.body[0].cells[4].type = 4;
    delete feed.body[0].cells[5].type;
    const def = parseMiniFeed(feed);
    expect(def.circled).toBeUndefined();
    expect(def.shaded).toBeUndefined();
    expect(buildGridPuzzle(def).circled).toBeUndefined();
  });

  it('falls back to formatted text, cleaning tags and entities', () => {
    const feed = feedFrom(SAMPLE_DEF);
    feed.body[0].clues[0].text = [
      {formatted: '<i>Spa</i> &amp; sauna&#8217;s&nbsp;&quot;places&quot;'},
    ];
    expect(parseMiniFeed(feed).across[1]).toBe('Spa & sauna’s "places"');
  });

  const spoilers: [string, (f: any) => void, string][] = [
    [
      'no body',
      f => {
        delete f.body;
      },
      'shape',
    ],
    [
      'no date',
      f => {
        delete f.publicationDate;
      },
      'shape',
    ],
    [
      'no dimensions',
      f => {
        delete f.body[0].dimensions;
      },
      'shape',
    ],
    [
      'too big',
      f => {
        f.body[0].dimensions.width = 15;
      },
      'size',
    ],
    [
      'cells short',
      f => {
        f.body[0].cells.pop();
      },
      'shape',
    ],
    [
      'rebus',
      f => {
        f.body[0].cells[0].answer = 'ST';
      },
      'rebus',
    ],
    [
      'digit',
      f => {
        f.body[0].cells[0].answer = '7';
      },
      'rebus',
    ],
    [
      'no clues',
      f => {
        f.body[0].clues = [];
      },
      'shape',
    ],
    [
      'numbering',
      f => {
        f.body[0].clues[0].label = '2';
      },
      'numbering',
    ],
    [
      'no text',
      f => {
        f.body[0].clues[0].text = [];
      },
      'shape',
    ],
  ];
  it.each(spoilers)('refuses %s', (_name, spoil, problem) => {
    const feed = feedFrom(SAMPLE_DEF);
    spoil(feed);
    let err: unknown;
    try {
      parseMiniFeed(feed);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(FeedError);
    expect((err as FeedError).problem).toBe(problem);
  });

  it('never puts clue text or answers in an error message', () => {
    const feed = feedFrom(SAMPLE_DEF);
    feed.body[0].clues[3].label = '9';
    try {
      parseMiniFeed(feed);
    } catch (e) {
      const msg = (e as Error).message;
      for (const e2 of SAMPLE_MINI.entries) {
        expect(msg).not.toContain(e2.clue);
        expect(msg).not.toContain(e2.answer);
      }
    }
  });
});

describe('a theme and its picture (owner, build 1115; invented data)', () => {
  const PIC = 'https://static01.nyt.com/sp-media/0123456789abcdef';
  /** The sample's 5×5 board as the NYT draws it: 5 squares of 55 + 6. */
  const themed = (extra: Record<string, unknown> = {}, body = {}) => {
    const f = feedFrom(SAMPLE_DEF);
    f.title = 'Invented Theme';
    f.assets = [{uri: PIC}];
    Object.assign(f.body[0], {
      board: '<svg viewBox="0 0 281 281"></svg>',
      overlays: {beforeStart: 1},
      ...body,
    });
    return Object.assign(f, extra);
  };

  it("reads the theme's name and the picture shown from the start", () => {
    const def = parseMiniFeed(themed());
    expect(def.theme).toBe('Invented Theme');
    expect(def.overlay).toEqual({uri: PIC, width: 281, height: 281});
    const p = buildGridPuzzle(def);
    expect(p.theme).toBe('Invented Theme');
    expect(p.overlay).toEqual(def.overlay);
  });

  it('has neither without them (a Mini has no title)', () => {
    const def = parseMiniFeed(feedFrom(SAMPLE_DEF));
    expect(def.theme).toBeUndefined();
    expect(def.overlay).toBeUndefined();
  });

  it("leaves out a picture for after solving (it would give answers away), another host's, or one that doesn't fit the board", () => {
    const none = (f: any) => parseMiniFeed(f).overlay;
    expect(none(themed({}, {overlays: {afterSolve: 1}}))).toBeUndefined();
    expect(
      none(themed({assets: [{uri: 'https://example.com/sp-media/x'}]})),
    ).toBeUndefined();
    expect(
      none(themed({assets: [{uri: 'http://static01.nyt.com/sp-media/x'}]})),
    ).toBeUndefined();
    expect(none(themed({}, {overlays: {beforeStart: 2}}))).toBeUndefined();
    expect(
      none(themed({}, {board: '<svg viewBox="0 0 281 400"></svg>'})),
    ).toBeUndefined();
    expect(none(themed({}, {board: '<svg></svg>'}))).toBeUndefined();
    // The theme's name stays.
    expect(parseMiniFeed(themed({}, {overlays: {afterSolve: 1}})).theme).toBe(
      'Invented Theme',
    );
  });

  it('keeps a long or odd title to one short line', () => {
    const def = parseMiniFeed(themed({title: `  A\u0007${'b'.repeat(80)}  `}));
    expect(def.theme).toBe(`A${'b'.repeat(59)}`);
  });
});

describe('cleanClue and longDate', () => {
  it('cleans text', () => {
    expect(cleanClue('  a\n b  ')).toBe('a b');
    expect(cleanClue('&#x2014;&mdash;&unknown;')).toBe('——&unknown;');
  });

  it('formats dates without time-zone drift', () => {
    expect(longDate('2026-11-29')).toBe('Sunday, November 29, 2026');
    expect(longDate('2027-01-01')).toBe('Friday, January 1, 2027');
  });
});
