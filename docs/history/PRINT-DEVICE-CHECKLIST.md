# Crossword REVEAL in grey, and reading ahead (about 20 minutes)

Use the newest build; it replaces build 1107 (and 1108). What's new:

- **REVEAL on a Mini or Midi prints the letter in grey**, as the Minute
  Cryptic does. When you tap Done on the reveal screen, each revealed
  square gets a grey capital, your ink in that square is taken off, and
  the small grey triangle in the corner stays. A revealed square counts as
  right at CHECK; when the grid is solved, revealed squares stay grey and
  the rest print black.
- **The first CHECK should be much quicker.** While you write a Mini or
  Midi, each word you finish is read when you move on to another word, so
  CHECK only has to read what changed since (usually the last word). Any
  tap stops that reading first, after at most about half a second.

## Reading ahead

1. Install the newest green CI build from the `documents` branch
   (Artifacts, don't unzip, Add Plugin), restart.
2. **Writing feel:** start a new Midi (or clear one) and fill in the whole
   grid at your normal pace, switching ACROSS/DOWN as you like. Does the
   pen ever lag, stutter or drop a stroke? Does the screen ever freeze?
3. **First CHECK:** right after writing the last letter, tap CHECK.
   Roughly how long until "Is this what you wrote?" or the result?
   (Build 1107: 39 s on a full grid.)
4. **Taps while it reads:** write a word, move to another, then straight
   away tap ACROSS or DOWN. Does the tab still switch within a second or
   so?
5. Do the same on a Mini: CHECK quick?

## REVEAL in grey

6. On a Mini, write a wrong letter in a square, tap REVEAL, choose that
   square, Reveal, then Done. A grey letter in it, your ink gone, the
   triangle in the corner? Clear of the clue number and the triangle?
7. On a Midi, reveal an entry where some squares have your ink and some
   are empty. All its squares grey, the ink gone only there? The clue
   list on show and any grey line through a ticked clue still there?
8. Reveal another square: only the new square changes?
9. Fill in the rest and tap CHECK: "Solved! … (N revealed)", the revealed
   squares still grey and the others printed black? Do grey and black
   letters look the same size and place?

10. Puzzles → **Write log now**, copy the `log-session-…txt` file and
    upload it. Say anything that looked wrong.
