import {jsonShape, stringKind} from '../../src/nyt/shape';

// An invented 2×2 puzzle shaped like a crossword feed; not NYT content.
const DOC = {
  id: 12345,
  publicationDate: '2026-11-29',
  constructors: ['Ann Example'],
  body: [
    {
      dimensions: {width: 2, height: 2},
      cells: [
        {answer: 'Q', label: '1', type: 1, clues: [0, 2]},
        {answer: 'Z', type: 1, clues: [0, 3]},
        {},
        {answer: 'X', label: '3', type: 1, clues: [1, 3]},
      ],
      clues: [
        {direction: 'Across', label: '1', text: [{plain: 'Secret clue words'}]},
        {
          direction: 'Down',
          label: '2',
          text: [{formatted: '<i>Hidden</i> &amp; more'}],
        },
      ],
    },
  ],
};

describe('stringKind', () => {
  it('classifies without keeping content', () => {
    expect(stringKind('')).toBe('empty');
    expect(stringKind('Q')).toBe('letter');
    expect(stringKind('ZEBRA')).toBe('letters');
    expect(stringKind('12')).toBe('digits');
    expect(stringKind('2026-11-29')).toBe('date');
    expect(stringKind('https://x.example/a')).toBe('url');
    expect(stringKind('<i>a</i>')).toBe('html');
    expect(stringKind('a b, c')).toBe('text');
  });
});

describe('jsonShape', () => {
  const lines = jsonShape(DOC);
  const text = lines.join('\n');

  it('lists every path with types, lengths, keys and number values', () => {
    expect(lines).toContain('$.body: array, len 1');
    expect(text).toMatch(/\$\.body\[\]\.cells: array, len 4/);
    expect(text).toMatch(
      /\$\.body\[\]\.cells\[\]: object \(4\), \{answer\?, label\?, type\?, clues\?\}/,
    );
    expect(text).toMatch(
      /\$\.body\[\]\.cells\[\]\.type: number \(3\), values 1/,
    );
    expect(text).toMatch(
      /\$\.body\[\]\.cells\[\]\.clues\[\]: number \(6\), values 0,1,2,3/,
    );
    expect(text).toMatch(
      /\$\.body\[\]\.cells\[\]\.answer: string \(3\), letter×3, length 1/,
    );
    expect(text).toMatch(/\$\.id: number, range 12345/);
  });

  it('never contains any string content', () => {
    for (const secret of [
      'ZEBRA',
      'Secret',
      'clue words',
      'Hidden',
      'Ann Example',
      '2026-11-29',
      '&amp;',
    ]) {
      expect(text).not.toContain(secret);
    }
    // The single-letter answers never appear on their own.
    expect(text).not.toMatch(/\b[QZX]\b/);
  });

  it('folds data-like keys: ids, dates, all-capital words, and big maps', () => {
    const byDate = {'2026-11-29': {a: 1}, '2026-11-30': {a: 2}};
    expect(jsonShape(byDate).join('\n')).toMatch(/\$\.\*: object \(2\)/);
    const answerKeyed = {wordList: {CRANE: true, SLATE: true}};
    const keyed = jsonShape(answerKeyed).join('\n');
    expect(keyed).not.toMatch(/CRANE|SLATE/);
    expect(keyed).toMatch(/\$\.wordList\.\*: boolean \(2\)/);
    const big = Object.fromEntries(
      Array.from({length: 30}, (_, i) => [`field${i}`, i]),
    );
    expect(jsonShape(big).join('\n')).not.toMatch(/field\d/);
  });

  it('caps the output', () => {
    const wide = Object.fromEntries(
      Array.from({length: 15}, (_, i) => [
        `group${i}`,
        Object.fromEntries(
          Array.from({length: 15}, (__, j) => [`item${j}`, j]),
        ),
      ]),
    );
    const out = jsonShape(wide, {maxLines: 10});
    expect(out).toHaveLength(11);
    expect(out[10]).toMatch(/more paths/);
  });

  it('copes with very large arrays', () => {
    const many = Array.from({length: 300000}, (_, i) => i);
    expect(jsonShape({many}).join('\n')).toMatch(/range 0–299999/);
  });
});
