# Printed answers, Daily Puzzles and the clue line (about 20 minutes)

Use the newest build; it replaces build 1105. What's new:

- **New games go in `Document/Games/Daily Puzzles/<date>/`.** Games
  already in `Document/Games/<date>/` stay there and still open from Play.
- **A new Midi shows its Across clues straight away** (it waits for the
  device to report the note open).
- **The Midi clue you tick shows as a grey line through the clue**, not a
  grey tick in the box. Tick the box again, or erase the line, to undo it.
- **A solved grid is printed.** When CHECK finds every square right
  (Mini, Midi), each square gets a printed capital and your ink in the
  grid is taken off. The Minute Cryptic does the same with a right
  answer; revealed letters stay grey.
- **A second CHECK should be quick** (a second or two): marks within 2 px
  are kept, and ink that hasn't changed isn't read again.

1. Install the newest green CI build from the `documents` branch
   (Artifacts, don't unzip, Add Plugin), restart.
2. **New folder** (only for a game not yet opened today, or tomorrow):
   open it from a note. Is it in `Document/Games/Daily Puzzles/<date>/`?
   An older game in `Document/Games/<date>/` still opens from Play?
3. **New Midi:** do the Across clues show without tapping a tab?
4. **Clue line:** on a Midi, tick two clue boxes with the pen and switch
   to DOWN and back. Is each ticked clue crossed through with a grey line
   (both lines of a two-line clue), its box empty? Tick one box again and
   switch: is its line gone? Erase the other line with the eraser and
   switch: gone too?
5. **Second CHECK speed:** on a Mini or Midi that isn't solved yet, tap
   CHECK, then CHECK again without changing anything. Roughly how long
   did each take?
6. **Solved Mini or Midi:** finish a grid and tap CHECK. Roughly how long
   until the dialog? Does it end "Your answers are now printed in the
   grid."? On screen: a printed letter in every square, your ink gone,
   the clue numbers and ticks still there, ink outside the grid kept?
7. Tap CHECK again: quick, no "Is this what you wrote?", "Solved!".
   On a Midi, tap DOWN and ACROSS: the letters stay?
8. **Minute Cryptic, right answer** (with a revealed letter if you like):
   tap CHECK and confirm. Do your letters turn into black print, a
   revealed letter stay grey, your ink go, any underline in the clue
   stay? Tap REVEAL: it says it's solved and changes nothing.
9. Puzzles → **Write log now**, copy the `log-session-…txt` file and
   upload it. Say anything that looked wrong, or any letter that sat
   oddly in its square.
