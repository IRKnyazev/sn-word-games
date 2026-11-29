import {
  judgeWordle,
  scoreGuess,
  wordleSummary,
  type RowReading,
} from '../../src/games/wordle';

const S = (g: string, a: string) =>
  scoreGuess(g, a)
    .map(s => (s === 'correct' ? 'G' : s === 'present' ? 'Y' : '.'))
    .join('');

describe('scoreGuess (invented words)', () => {
  it('marks right spots, other spots and misses', () => {
    expect(S('CRANE', 'CRANE')).toBe('GGGGG');
    expect(S('STONE', 'NOTES')).toBe('YYYYY');
    expect(S('PLUMB', 'CRANE')).toBe('.....');
  });

  it('counts repeated letters only as often as the answer has them', () => {
    expect(S('LLAMA', 'HELLO')).toBe('YY...');
    expect(S('ALLEY', 'HELLO')).toBe('.YGY.');
    expect(S('EERIE', 'THERE')).toBe('Y.Y.G');
    expect(S('SPEED', 'ABIDE')).toBe('..Y.Y');
  });

  it('is case-insensitive and rejects other lengths', () => {
    expect(S('crane', 'CRANE')).toBe('GGGGG');
    expect(() => scoreGuess('CRAN', 'CRANE')).toThrow();
  });
});

describe('judgeWordle', () => {
  const word = (w: string): RowReading => ({kind: 'word', word: w});
  const empty: RowReading = {kind: 'empty'};

  it('stops at the solving row and ignores rows after it', () => {
    const r = judgeWordle(
      [word('PLUMB'), word('CRANE'), word('STONE'), empty, empty, empty],
      'CRANE',
      1,
    );
    expect(r.solvedAt).toBe(1);
    expect(r.rows[0].scores).toHaveLength(5);
    expect(r.rows[2].scores).toBeUndefined();
    expect(r.ignored).toEqual([2]);
    expect(wordleSummary(r)).toMatch(/^Solved in 2!/);
  });

  it('reports incomplete rows and never shows the answer', () => {
    const r = judgeWordle(
      [
        word('PLUMB'),
        {kind: 'incomplete', read: 'CR?NE'},
        empty,
        empty,
        empty,
        empty,
      ],
      'CRANE',
      1,
    );
    const msg = wordleSummary(r);
    expect(msg).toMatch(/Row 2: read "CR\?NE"/);
    expect(msg).not.toMatch(/CRANE/);
  });

  it('says when the guesses are used up', () => {
    const rows = Array.from({length: 6}, () => word('PLUMB'));
    expect(wordleSummary(judgeWordle(rows, 'CRANE', 1))).toMatch(
      /Out of guesses/,
    );
  });

  it('nudges when nothing is written', () => {
    expect(
      wordleSummary(judgeWordle(Array(6).fill(empty), 'CRANE', 1)),
    ).toMatch(/Nothing written yet/);
  });
});
