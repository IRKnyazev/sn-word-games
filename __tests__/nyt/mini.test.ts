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
