import {
  hardModeProblem,
  judgeWordle,
  scoreGuess,
  wordleSummary,
  type RowReading,
  keyStates,
  settleWithList,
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

  it('leaves out a guess the word list refuses, and says so', () => {
    const accepts = (w: string) => w !== 'QZXJV';
    const r = judgeWordle(
      [word('PLUMB'), word('QZXJV'), word('STONE'), empty, empty, empty],
      'CRANE',
      1,
      {accepts},
    );
    expect(r.rows[1].notInList).toBe(true);
    expect(r.rows[1].scores).toBeUndefined();
    expect(r.rows[0].scores).toHaveLength(5);
    expect(r.rows[2].scores).toHaveLength(5);
    expect(r.solvedAt).toBeNull();
    const msg = wordleSummary(r);
    expect(msg).toMatch(
      /Row 2 was read as QZXJV, which isn't in the NYT's word list/,
    );
    expect(msg).not.toMatch(/CRANE/);
  });

  it('always takes the answer, even if the list refuses it', () => {
    const r = judgeWordle(
      [word('CRANE'), empty, empty, empty, empty, empty],
      'CRANE',
      1,
      {accepts: () => false},
    );
    expect(r.solvedAt).toBe(0);
    expect(r.rows[0].notInList).toBeUndefined();
  });

  it('does not count a refused guess as a used guess', () => {
    const rows = [
      ...Array.from({length: 5}, () => word('PLUMB')),
      word('QZXJV'),
    ];
    const accepts = (w: string) => w !== 'QZXJV';
    expect(wordleSummary(judgeWordle(rows, 'CRANE', 1, {accepts}))).not.toMatch(
      /Out of guesses/,
    );
  });
});

describe('keyStates (invented words)', () => {
  it('keeps the best result per letter over the scored rows', () => {
    // Answer ROBOT. TOAST: T present, O correct, A, S absent.
    // BOOST: B present, O correct, O present, S absent, T correct.
    const r = judgeWordle(
      [
        {kind: 'word', word: 'TOAST'},
        {kind: 'incomplete', read: 'XY?··'},
        {kind: 'word', word: 'BOOST'},
        {kind: 'empty'},
      ],
      'ROBOT',
      0,
    );
    expect(keyStates(r)).toEqual({
      T: 'correct',
      O: 'correct',
      A: 'absent',
      S: 'absent',
      B: 'present',
    });
  });

  it('ignores rows after the solving row', () => {
    const r = judgeWordle(
      [
        {kind: 'word', word: 'ROBOT'},
        {kind: 'word', word: 'ZZZZZ'},
      ],
      'ROBOT',
      0,
    );
    expect(Object.keys(keyStates(r)).sort()).toEqual(['B', 'O', 'R', 'T']);
  });
});

describe('settleWithList (invented words)', () => {
  const list = new Set(['PLANT', 'PLONT', 'PLINT', 'PLYNT']);
  const inList = (w: string) => list.has(w);
  const one = (w: string) => [...w].map(l => [l]);

  it('takes the one listed way of reading the squares', () => {
    const choices = one('PLQNT');
    choices[2] = ['Q', 'A'];
    expect(settleWithList(choices, inList)).toEqual({
      word: 'PLANT',
      matches: 1,
    });
  });

  it('gives nothing when the list has none, or more than one', () => {
    expect(settleWithList(one('XXXXX'), inList)).toEqual({
      word: null,
      matches: 0,
    });
    const choices = one('PL?NT');
    choices[2] = ['I', 'L', 'Y'];
    expect(settleWithList(choices, inList)).toEqual({word: null, matches: 2});
  });

  it('gives nothing when a square has no reading, or there are too many ways', () => {
    const choices = one('PLANT');
    choices[4] = [];
    expect(settleWithList(choices, inList).word).toBeNull();
    const many = Array.from({length: 5}, () => [...'ABCDEFGH']);
    expect(settleWithList(many, () => true).word).toBeNull();
  });
});

describe('hard mode (the web game rules; invented words)', () => {
  const hint = (guess: string, answer: string) =>
    [guess, scoreGuess(guess, answer)] as const;

  it('keeps a letter in the right place there, first', () => {
    const [prev, sc] = hint('CRANE', 'CRISP');
    expect(hardModeProblem('TRICK', prev, sc)).toBe('1st letter must be C');
    expect(hardModeProblem('CHIRP', prev, sc)).toBe('2nd letter must be R');
  });

  it('uses every letter shown in the word, as many times as shown', () => {
    const [prev, sc] = hint('STEEL', 'EERIE');
    // Two E's showed elsewhere; one is dropped.
    expect(hardModeProblem('THEIR', prev, sc)).toBe('Guess must contain E');
    expect(hardModeProblem('EMCEE', prev, sc)).toBe(null);
    const [p2, s2] = hint('LEVEE', 'EERIE');
    expect(hardModeProblem('DEMON', p2, s2)).toBe('5th letter must be E');
    const [p3, s3] = hint('ROBIN', 'BLOOD');
    expect(hardModeProblem('BOXER', p3, s3)).toBe(null);
    expect(hardModeProblem('CLOTH', p3, s3)).toBe('Guess must contain B');
  });

  it('lets letters not in the word be used again', () => {
    const [prev, sc] = hint('PLANT', 'GLYPH');
    expect(hardModeProblem('PLANT', prev, sc)).toBe(null);
  });

  it("doesn't score a guess that breaks them, judged against the scored guess before it", () => {
    const rows: RowReading[] = [
      {kind: 'word', word: 'PLANT'},
      {kind: 'word', word: 'BRICK'},
      {kind: 'word', word: 'BLIMP'},
    ];
    const r = judgeWordle(rows, 'GLYPH', 0, {hard: () => true});
    expect(r.rows[1].scores).toBeUndefined();
    expect(r.rows[1].hardMode).toBe('2nd letter must be L');
    // Row 3 follows PLANT, the last scored guess.
    expect(r.rows[2].scores).toBeDefined();
    expect(wordleSummary(r)).toMatch(
      /Row 2 \(BRICK\): hard mode\. 2nd letter must be L\./,
    );
    // Off: every guess is scored.
    expect(judgeWordle(rows, 'GLYPH', 0).rows[1].scores).toBeDefined();
  });
});

describe('the dialog without REVEAL (owner, build 1115)', () => {
  it('shows the word when the sixth guess misses it, and only then', () => {
    const six: RowReading[] = Array(6).fill({kind: 'word', word: 'PLANT'});
    expect(wordleSummary(judgeWordle(six, 'GLYPH', 0), 'GLYPH')).toBe(
      'Out of guesses. The word was GLYPH.',
    );
    const five = six.slice(0, 5);
    expect(wordleSummary(judgeWordle(five, 'GLYPH', 0), 'GLYPH')).not.toMatch(
      /GLYPH/,
    );
  });

  it('says which written rows wait for the next CHECK', () => {
    const r = judgeWordle(
      [{kind: 'word', word: 'PLANT'}, {kind: 'empty'}, {kind: 'empty'}],
      'GLYPH',
      0,
    );
    expect(wordleSummary(r, 'GLYPH', [1, 2])).toBe(
      'Read: PLANT.\nOne guess per CHECK: rows 2, 3 wait. Tap CHECK again for the next.',
    );
  });
});
