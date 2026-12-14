# Midi plan

Goal: Puzzles → Play → **Today's Midi** prints the NYT's Midi (the mid-size
crossword between the Mini and the daily) on **one page** (owner's choice,
2026-12-05) and plays it like the Mini: CHECK (with "Is this what you
wrote?"), REVEAL, downloading again after an update.

## What the feed is (measured 2026-12-05, shape only)

- `GET /svc/crosswords/v6/puzzle/midi.json` (today) and
  `/midi/<date>.json` (by date), with `X-Games-Auth-Bypass: true`, no
  token: 200, the same v6 shape as the Mini.
- That day: 10 wide × 9 high, 18 blocks, 35 clues (15 Across, 20 Down),
  clue text 27 characters on average, 56 at most.

## Page

- The Mini's page is unchanged.
- The Midi's squares start at the Mini's rule (1300 px across the grid,
  130 px for 10×9) and shrink in 5 px steps, never below 100 px (≈ 8.5 mm),
  until its clues fit above the buttons; clue text 28, then 24 px.
- Clues flow Across then Down through two columns (a heading never ends a
  column), each with its tick box.
- Squares' numbers are smaller (24 px). Buttons where they always are.
- Bigger Midis that don't fit even then are refused with a message.

## Ids and files

- Puzzle `nyt-midi-<date>`, note `Midi - nyt-midi-<date>`, template
  `midi-nyt-midi-<date>-<id>`, kept feed `nyt/midi-<date>.json`.

## Done (layout 2): switch the clue area — was the next step

Explore toggling the clue area between Across and Down on the one page,
so each list gets the whole width (bigger text, bigger squares):
e.g. an ACROSS/DOWN button that lays a picture of the other list over the
printed one (pictures sit under the ink; measured in P10). To probe first:
how the tick and cross marks and the owner's notes in the clue area look
when the picture is swapped, and how fast the swap is.

Built (layout 2, 2026-12-05): ACROSS / DOWN tabs between REVEAL and CHECK;
the page prints Across, DOWN lays the Down list (and the tabs' state) over
it as pictures; squares grow to about 153 px; clue text 28 px.
