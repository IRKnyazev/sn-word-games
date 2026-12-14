# M3 plan — Wordle

Goal: Puzzles → Play → **Today's Wordle** prints a 6×5 grid for today's NYT
Wordle as a note page; the owner writes a guess per row with the pen and
taps **CHECK**; squares are shaded like the game. Started 2026-11-29 after
M2 was merged.

Owner decisions so far (2026-11-29):

- **Feedback = grey squares**: dark grey for the right letter in the right
  spot, light grey for a right letter in another spot, nothing otherwise.
  The greys are P6's (M0): dark `#9d9d9d`, light `#c9c9c9`.
- **No guess is refused.** *(Replaced 2026-12-10: a guess must now be in
  the NYT's word list, downloaded on the device; see DECISIONS.)* There's no NYT endpoint to submit a guess to
  (the game checks words inside the web page against its own lists), and
  the owner doesn't want a word the NYT accepts to be denied. So every
  written row is scored, as on paper; the dialog shows what was read so a
  misread is easy to fix.

## What has to be learnt first (M3.0, one device session)

1. **Does a grey tile hide ink written before it?** Plugin-inserted
   pictures may draw over the owner's letters. **P10** prints four squares;
   the owner writes a letter in each; the plugin shades them with solid
   tiles (the P6 greys) and see-through ones (black with transparency: the
   same grey on white, ink stays black, if the note app blends alpha).
2. **Today's Wordle feed** (`/svc/wordle/v2/YYYY-MM-DD.json`, 200 without a
   token in M0's P5): **P8** logs its shape only; it holds the answer.

## Then (M3.1)

- Page: title and date, a 6×5 grid of large squares, CHECK (and a finger-
  only "Show the answer" behind a confirmation), drawn on the device.
- CHECK reads each written row as a word (rows read well, M1/M2), scores
  it with Wordle's rules (repeated letters included), shades the squares
  with the tile style P10 picks, and stops at the first all-right row.
- The feed (it holds the answer) stays in the plugin's private folder,
  first copy per date; never logged. Logs show counts only.
- Reopen today's note; offline uses the kept feed.
