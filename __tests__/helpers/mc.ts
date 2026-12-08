/**
 * An invented Minute Cryptic feed, shaped like the site's JSON (M-C.0).
 * Not a real puzzle: the clue, answer, hints and setter are made up.
 */
export const MC_DATE = '2026-11-27';

/** Parts joined: "Invented clue about nothing" (27 characters). */
export const MC_FEED = {
  puzzleId: '00000000-0000-4000-8000-000000000000',
  date: MC_DATE,
  clue: [
    {text: 'Invented', type: null},
    {text: 'clue', type: null},
    {text: 'about', type: null},
    {text: 'nothing', type: null},
  ],
  answer: 'pen nib',
  config: [3, 3],
  puzzlePieces: {},
  letterRevealOrder: [5, 0, 3, 1, 4, 2],
  hints: [
    {
      text: 'First made-up hint.',
      type: 'definition',
      colour: 'a',
      highlighting: [[0, 8]],
    },
    {
      text: 'Second made-up hint.',
      type: 'wordplay',
      colour: 'b',
      highlighting: [
        [9, 13],
        [14, 19],
      ],
    },
    {
      text: 'Third made-up hint.',
      type: 'answer',
      colour: 'c',
      highlighting: [],
    },
  ],
  hint: null,
  par: 2,
  parDetails: null,
  setterName: 'Made-Up Setter',
  hasBonus: false,
};

/** Words from the feed that must never reach a log. */
export const MC_SECRETS = [
  'PENNIB',
  'PEN NIB',
  'pen nib',
  'Invented',
  'nothing',
  'made-up hint',
  'Made-Up Setter',
];
