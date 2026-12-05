# Minute Cryptic plan (after M3)

Goal: Puzzles → Play → **Today's Minute Cryptic** prints today's clue as a
note page; the owner writes the answer in letter boxes with the pen;
**HINT** gives the setter's hints one at a time, **CHECK** says right or
wrong, **REVEAL** gives letters. Source and shape: `docs/DECISIONS.md`
(2026-12-05). Owner's choice: the website's own data, for personal use.

## What the feed gives (shape only)

- `clue`: the clue in parts; `hints`: three, each with text and the parts
  of the clue it highlights (`highlighting`: character ranges);
  `answer` and one `puzzlePieces` entry per letter; `letterRevealOrder`;
  `par` (hints + letters revealed a solver "should" need); `setterName`.
- Only today's puzzle without an account; `tz` decides the day.

## Page (drawn on the device, like the Mini and Wordle)

- Title, date, setter; the clue large, with its letter count.
- A row of letter boxes; CHECK and REVEAL where they are on the other
  games; a **HINT** button (new spot, e.g. in the middle).
- A small "par" note and a line for hints used / letters revealed.

## Play

- **HINT**: shows the next hint on a finger-only screen; on the page the
  clue parts it highlights get underlined (geometry lines, our marks).
- **CHECK**: reads the boxes as one word (rows read well), asks "Is this
  what you wrote?", then ticks or crosses the answer.
- **REVEAL**: one letter at a time in the feed's reveal order, shown on a
  screen; the box gets the grey triangle, as in the Mini.
- State: hints used, letters revealed, solved, compared with par.

## Before building (M-C.0, one device session)

1. Probe: fetch today's Minute Cryptic on the Manta, log the shape only,
   and the device's time zone name (does Hermes give one?).
2. Decide with the owner: hints on a screen or printed into the page as
   they're asked for; how the clue's highlighted parts should look.

## Open

- An older puzzle whose kept copy an update cleared can't be fetched again
  (no archive without an account): keep it, and say so if it's gone.
- The bonus puzzle (`hasBonus`): later, if wanted.
