# Minute Cryptic plan (starts once Wordle is finished)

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

- **HINT** (owner's choice, 2026-12-05): shows the next hint in a prompt
  (the firmware dialog on the page, like CHECK's), not on a screen and not
  printed on the page. The clue parts it highlights are marked in the
  prompt's text (how exactly: decided with the owner at M-C.0).
- **CHECK**: reads the boxes as one word (rows read well), asks "Is this
  what you wrote?", then ticks or crosses the answer.
- **REVEAL**: one letter at a time in the feed's reveal order, printed in
  its box in grey, as the website fills it in (M-C.2; planned as a dialog
  and the Mini's grey triangle, changed: see DECISIONS 2026-12-08).
- State: hints used, letters revealed, solved, compared with par.

## Before building (M-C.0, one device session)

1. Probe: fetch today's Minute Cryptic on the Manta, log the shape only,
   and whether the device gives a time zone name (not the name: it says
   roughly where the owner is). The site needs the zone to pick "today";
   it's what the owner's browser sends anyway.
2. Decide with the owner how the hint prompt marks the clue's
   highlighted parts.

P11 does both (`docs/history/MC.0-DEVICE-CHECKLIST.md`):

- **Fetch** asks for today three ways: with the zone the device names
  (Intl), with the clock's offset as an `Etc/GMT±N` zone, and with no zone.
  It logs each status, whether each is the same puzzle as the first, the
  first one's shape, whether its date is the device's date, and lengths
  that show what the hints' highlight ranges count. If no zone (or the
  offset) gives the same puzzle, the game can send less.
- **Hint styles** shows an invented clue in the firmware dialog, its
  marked part shown 7 ways: [brackets], CAPITALS, «guillemets», combining
  underline, Unicode bold, ▶arrows◀, and the part repeated below. The
  owner picks one; the device shows which characters its font has.

## M-C.0 results (build 1080)

- Send the clock's offset as `Etc/GMT±N` (the zone's name only when the
  offset isn't whole hours); no zone answers 400.
- Hints show the highlighted part in bold (owner's choice).
- Highlight ranges count characters of the clue's parts joined with
  spaces; M-C.1 checks whether ends are inclusive.
- `config` gives the word lengths, so the letter boxes can show the gaps
  between words.

## M-C.1: today's page, HINT and CHECK

- **Today's Minute Cryptic** (Play): fetches today's puzzle with the
  clock's offset, keeps it in the plugin's private folder, draws the page
  and makes "Minute Cryptic - YYYY-MM-DD" (template `mc1-<date>-<id>`).
- The page: title, setter, the clue in 48 px (up to 8 lines) with its
  word lengths, one box per letter with a half-box gap between words
  (boxes 70–170 px, sized to fit up to 20 letters), a spot for CHECK's
  tick or cross under them, then REVEAL, **HINT** and CHECK at the
  bottom. REVEAL and CHECK are where every game has them.
- **HINT**: the first tap shows hint 1. After that HINT shows the latest
  hint again and asks "Show hint 2? It counts toward par." (Next hint /
  Close). After the last one it shows it again and says so. Hints used are
  kept in the state (`hint1`…). The log says which hint, and how many of
  its ranges end at a word's end read each way (exclusive / inclusive):
  that settles the range question without logging the clue.
- **CHECK**: reads the boxes as one word, box by box where that doesn't
  fit; empty or unread boxes are shown ("PE· N?B") and nothing is judged.
  Otherwise "Is this what you wrote?", then a tick or a cross under the
  boxes, and hints used against par. Logs: counts only.
- **REVEAL** says it comes in the next build.
- Build 1084: all of it worked on the device; hint ranges are
  [start, end). The owner asked for an **anagram wheel**: one grey dot
  per letter around a circle below the instructions (page version 2).
- Build 1085: the screen kept the old tick or cross after a new CHECK, so
  the tap dots now go in a write of their own first. Page version 3 (owner):
  title lower, boxes right under the clue, a bigger wheel in the middle,
  the notes just above the buttons.
- Build 1086: the mark changed at once. A CHECK with a box empty left the
  owner's letters off the screen until the next write, and the eraser
  erased part of a mark. So dialogs that change nothing redraw the page
  first, and the tick and cross are a picture.
- Owner: choose the hint, as on the website. Page version 4: one button
  per hint, named by its type (DEFINITION, INDICATOR, FODDER), between
  REVEAL and CHECK; a tap shows that hint, counted toward par once.

## M-C.2 REVEAL (build 1092: works on the device)

- REVEAL asks ("Reveal a letter? It counts toward par."), then prints the
  next letter of `letterRevealOrder` in its box: a grey capital, as a
  picture the eraser can't reach. State key `letterN` (box N, from 1);
  letters count toward par with hints. Ink in that box is taken out with
  it (owner). CHECK takes a revealed letter as written, from the state or
  from the picture on the page.

## Open

- An older puzzle whose kept copy an update cleared can't be fetched again
  (no archive without an account): keep it, and say so if it's gone.
- The bonus puzzle (`hasBonus`): later, if wanted.
