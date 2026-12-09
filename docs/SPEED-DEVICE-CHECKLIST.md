# Speed pass and Wordle device test (about 20 minutes)

Use the newest build; it replaces build 1104. What's new:

- **Wordle prints a checked guess.** After CHECK, each letter of a scored
  row is printed in its square on the square's grey (white when it isn't
  in the word), and your ink in that row is taken out. A printed row
  can't be changed and isn't read again, so later CHECKs read only the
  new row.
- **New pages draw faster** (about 4 s before; this build should be
  nearer 1.5 s).
- **CHECK on the Mini and Midi reads less.** A Down answer is read only
  where the Across answers leave a square undecided, so a solved grid
  reads Across only. A second CHECK changes only the marks that changed.
- **Midi tab switches** rewrite only the clue list, not the grid's marks.
- **Two different buttons can be tapped quickly** (two hint buttons, a
  tab then CHECK). A double tap on the same button still counts once.
- **Minute Cryptic REVEAL** keeps letters already printed on the page,
  even though this update has emptied the plugin's saved state again.
- **Write log now** saves a new file each time and says how many lines it
  has and the time on its last line.

1. Install the newest green CI build from the `documents` branch
   (Artifacts, don't unzip, Add Plugin), restart.
2. **Minute Cryptic REVEAL:** open today's (or yesterday's) Minute
   Cryptic that already has a revealed letter. Tap REVEAL once. Do the
   letters already shown stay, with one new letter added?
3. **Mini or Midi CHECK, solved:** on a filled-in grid, tap CHECK. Roughly
   how many seconds until the result (it was about 11 s on the 7×7)?
4. Tap CHECK again without changing anything: faster still? The marks
   look the same?
5. Change one letter to a wrong one and CHECK: a cross where expected,
   the other ticks unchanged on screen?
6. **Midi tabs:** tap DOWN and ACROSS a few times, by pen and by finger.
   Each time, does the whole list change on screen, with your ticks kept?
7. **Hints:** on a Minute Cryptic, tap two different hint buttons within
   a second or two: both answer. Double-tap one: one answer.
8. **A new page** (only if a game hasn't been opened today; tomorrow is
   fine too): open it from a note. Roughly how long until the page shows?
9. **Wordle** (on one you haven't started: a Wordle begun before this
   build may look odd; tomorrow's is fine): write a guess in row 1, tap
   CHECK, Check it. Does the row show printed letters on the greys, with
   your ink gone and the keyboard shaded? Roughly how many seconds?
10. Write over a printed letter, write a second guess in row 2, tap
    CHECK. Is only row 2 asked about? Is your scribble on row 1 ignored
    (and left on the page)? Row 2 printed?
11. Write a row with only four letters and tap CHECK: it asks you to fix
    it, and its ink stays.
12. Puzzles → **Write log now**. The message gives the file
    (`log-session-…txt`), its line count and the time on its last line.
    Copy that file to your computer, check its last line has that time,
    and upload it. Say anything that looked wrong or felt slower.
