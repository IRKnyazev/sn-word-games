# Final test plan: every game, and the cases that could confuse

Use the newest green build from the `documents` branch. This plan covers
everything built so far, and the moments where it could be unclear why
something didn't work. Each step says what you should see. Anything else,
or anything that leaves you wondering what happened, is a finding, even
if the game still works.

You don't need to do it all in one sitting. Do a part, tap Puzzles →
**Write log now**, and send the `log-session-…txt` file with the step IDs
(e.g. "W7 failed: …"). A photo helps whenever the page looks wrong.

Words like *Check it* and *Fix it* are the dialog's buttons: *Check it* is
the black one on the right.

**Changed after the build 1115 round** (steps marked *changed* or *new*):
the Mini takes clue ticks like the Midi (M1, M11); the crossword band is
one thin line a side, comes back if erased, and goes when its entry is
right (M8–M10, D9); quick clue taps queue up (M9); a reopened Midi no
longer doubles its marks (P2); Play from a PDF opens a recent puzzle note
first (P4); the Midi prints its theme and lays the NYT's theme picture
over the grid (D10); Wordle takes one guess per CHECK, has HARD MODE
instead of REVEAL, and shows the word when the guesses run out
(W9–W10, W13); CHECK this puzzle is gone from the menu. *New since
build 1117:* Another day in the menu: tap the date for a calendar, then
play that day's Mini, Midi or Wordle (S7); the theme picture is darker
(D10). *New since build 1118:* the NYT daily Crossword (K1–K9), also
under Another day.

---

## S. Setup and the menu

- **S1. Install.** Add Plugin with the new build, restart. Open a note,
  tap Puzzles.
  *Expect:* it asks for file access and network access only if they're
  missing (you found an update keeps them, and uninstalling resets
  them). The menu shows Play (Today's Mini, Midi, Crossword, Wordle,
  Minute Cryptic, Open puzzles folder), Setup (Import NYT token, Forget NYT token), Show
  log and Write log now (*changed:* no CHECK this puzzle; *new:* Another
  day, under Setup).
- **S2. Refuse a permission.** If you're willing: refuse network access,
  then tap Today's Wordle.
  *Expect:* "Permission refused: …" in the menu, no note made. Open
  Puzzles again: it asks again. Allow it.
- **S3. Puzzles from a PDF.** Open a PDF or EPUB, tap Puzzles.
  *Expect:* the same menu. Nothing happens to the document.
- **S4. Show log** and **Write log now.**
  *Expect:* the log on screen; then "This session's whole log (N lines,
  last at HH:MM:SS): …/log-session-….txt". The last time matches the last
  line of the copy you upload.
- **S5. Forget NYT token** (none stored).
  *Expect:* "There was no NYT token stored." (The games don't need a token
  today.)
- **S6. Open puzzles folder (new).** From a note, and once from a PDF.
  *Expect:* the menu closes and the file manager shows
  Document/Games/Daily Puzzles with a folder per day. This uses a call
  we haven't tried on a folder before: if nothing opens, or a dialog says
  it couldn't, Write log now (the `folder` line says what the device
  answered).
- **S7. Another day (new).** Under Setup: the date (yesterday at first)
  and Mini, Midi, Crossword and Wordle buttons. Tap the date.
  *Expect:* a calendar over the menu: the month, « Year, ‹ Month,
  Month ›, Year », the days in weeks from Sunday, today outlined, the
  date chosen in black, days after today greyed and not tappable.
  Tap a day: the calendar closes and the date shows it. Cancel closes it
  without a change. Then Mini, Midi or Wordle closes the menu and opens
  that day's note in Document/Games/Daily Puzzles/<that date>, made as
  Today's is (a note already there is reopened as it is). CHECK and
  REVEAL (HARD MODE on the Wordle) work as on any day. The log has an
  `earlier Mini`, `earlier Midi` or `earlier Wordle` line with the date.

## P. Starting a game (Play), for each of the four games

Do P1–P4 for each game the first time today, online.

- **P1. First time today.** Tap Today's Mini (then Midi, Wordle, Minute
  Cryptic).
  *Expect:* the menu closes and the game's note opens, in
  `Document/Games/Daily Puzzles/<today>/` (`Mini.note`, `Midi.note`,
  `Wordle.note`, `Minute Cryptic.note`). The first download of a session
  can take about 10 s; later ones are quick. Today's Wordle also
  downloads its word list once (under a second).
- **P2. Again.** Tap the same game again.
  *Expect:* the same note reopens, with your ink; no second note. On the
  Midi (*changed*), its list and marks are as you left them; the log's
  marks counts don't double (build 1115 said "22 of 11").
- **P3. The Midi's clues.** On a new Midi:
  *Expect:* the Across list is printed in the panel within a couple of
  seconds. If it isn't, a dialog says "Tap ACROSS or DOWN to show the
  clues." (before, this message was lost).
- **P4. From a PDF (changed).** In a PDF, tap Puzzles → a game you
  already opened today.
  *Expect:* its note opens. For a game **not** made yet today: your
  newest puzzle note of the last two weeks opens for a moment, then the
  new game's note opens. (The Supernote makes notes only while a note is
  open.) With no puzzle note from the last two weeks: "Couldn't make the
  game from here: … Open any note, then Puzzles → Play."
- **P5. Two taps.** Tap two games quickly one after the other.
  *Expect:* the first game opens; the second tap is ignored (as you saw
  on build 1115).
- **P6. Offline, today's already downloaded.** Wi-Fi off, tap each game
  you opened in P1. Then again with Wi-Fi on but no internet (e.g. a
  phone hotspot with its data off), if you can.
  *Expect:* each opens at once, no question. (Build 1112 waited 20 s for
  the NYT before opening today's Mini or Midi.)
- **P7. Offline, Mini or Midi not downloaded today** (do this tomorrow
  morning before opening it, or on a day you haven't opened it). Wi-Fi
  off, tap Today's Mini. Deleting today's note doesn't set this up: the
  downloaded puzzle stays on the device, so a new note is made from it
  (as you found).
  *Expect (new):* a dialog: "Couldn't reach the NYT… Today's Mini (date)
  isn't on this Supernote yet. The newest Mini here is (date). Open it
  now? …" with **Open (weekday)'s** and **Not now**.
  - *Not now:* the menu stays open and says nothing was opened.
  - *Open:* that day's note opens.
- **P8. Offline, Wordle or Minute Cryptic not downloaded today.**
  *Expect:* the menu says "Couldn't reach the NYT. Check Wi-Fi and try
  again." (Minute Cryptic: "Couldn't reach Minute Cryptic. …"). No note
  is made.
- **P9. Before the crosswords come out** (in Manila, before 11:00; before
  07:00 on a Sunday). Online, tap Today's Mini.
  *Expect:* "Today's Mini (date) isn't out yet. The NYT puts it out at
  HH:MM your time… Open (weekday)'s Mini instead?" **Not now** makes
  nothing and says to try again then; **Open** opens yesterday's.
  Wordle and Minute Cryptic aren't affected (they go by your date).
- **P10. A new day.** After midnight, tap each game.
  *Expect:* a new folder for the new date, new notes. Yesterday's notes
  stay where they were and still play.

## M. The Mini

- **M1. Write and CHECK** a few right answers and one wrong letter. First
  tick two clues' boxes with the pen, as on the Midi (*changed*).
  *Expect:* "Is this what you wrote?" with the grid as read, one line per
  row (■ for black squares), and "Read two ways:" for squares the Across
  and Down words read differently. *Fix it* changes nothing; *Check it*
  takes your two pen ticks off and draws a grey line through those
  clues, puts a tick or a cross in each clue's box and a slash across the
  corner of each wrong square.
- **M2. CHECK again without changing anything.**
  *Expect:* no question, about a second.
- **M3. Reading ahead.** Fill the rest at your normal pace, then CHECK.
  *Expect:* the pen never lags or drops a stroke; CHECK takes a few
  seconds, not tens.
- **M4. REVEAL** a square with a wrong letter in it: REVEAL → choose the
  square → Reveal → Done.
  *Expect:* a grey letter in the square, your ink there gone, the small
  grey triangle in the corner. Clear of the clue number.
- **M5. Solve.** Fix everything and CHECK.
  *Expect:* "Solved! Every square is right (N revealed)". Your letters
  are replaced by printed black capitals, revealed ones stay grey, your
  ink in the grid is gone. CHECK again: nothing is read or asked.
- **M6. Ink on the buttons.** Tap CHECK with the pen.
  *Expect:* the pen's dot on the button is tidied away.
- **M7. Dialog closed without an answer.** Tap CHECK, then close the "Is
  this what you wrote?" question without answering (tap outside it).
  *Expect:* "The question closed without an answer, so nothing was
  checked. Tap CHECK again." (Left open, it simply stays open: fine.)
- **M8. Tap a number in the grid (new).** Tap a square's printed number,
  once with the pen and once with a finger. Try a number that starts both
  an Across and a Down, and one that starts only one.
  *Expect:* within a few seconds a thin grey frame (one 3 px line a
  side, *changed*) appears just inside the border of that number's
  squares (both words, if it starts two), drawn whole (build 1115 once
  showed half the old frame and half the new), then a
  dialog with each clue that starts there, e.g. "1 Across (5)" and the
  clue. OK closes it (a finger on OK leaves no dot). The pen's dot on the
  number is gone. Tap the same number again: the dialog again, the band
  stays.
- **M9. Tap a clue in the list.** Tap a clue's words (not its box).
  *Expect:* its squares get the grey band, no dialog; any other band
  goes. Tap the same clue again: the band goes. Tap another clue: the
  band moves there. *Changed:* tap several clues quickly with the pen:
  each tap that comes while another runs waits (the latest one), so the
  band ends on the last clue tapped, and no pen dots stay on the numbers
  or clues (build 1115 left ten).
- **M10. The band and the rest (new).** With a band on, write in its
  squares, CHECK, REVEAL a square in it, tap CHECK with the pen.
  *Expect:* the band stays through all of these and doesn't change what
  is read (the band isn't ink). *Changed:* it goes at CHECK once its
  entry is right (not only when the grid is solved).
  Writing a letter in a square never brings up a clue: only a dot-sized
  tap on the number does. If one does, say which letter and square.

- **M11. Clue ticks (new).** Tick a clue's box, CHECK; then tick the
  same box again, CHECK; then erase a grey line with the eraser, CHECK.
  *Expect:* the first CHECK draws the grey line (as M1); ticking the box
  again, or erasing the line, takes it off at the next CHECK. A pen tap's
  dot in a box isn't a tick.

## D. The Midi

- **D1. Tabs.** Tap ACROSS, then DOWN, then ACROSS quickly.
  *Expect:* the panel shows each list in turn and ends on the last one
  tapped; no pen dots left on the tabs.
- **D2. Your clue ticks.** Tick a clue's box with the pen.
  *Expect:* a grey line through that clue's number and text. Switch tabs
  and back: still there. Tick the box again, or erase the line: the line
  goes.
- **D3. CHECK** with a mix of right and wrong answers. Then tick two
  more clues and CHECK again.
  *Expect:* as M1; CHECK's tick or cross sits in the box, and your grey
  line through a clue stays. If bits of your removed ticks stay on screen
  (build 1115's photo), close the note and open it again: tell me whether
  they're still there (a screen leftover, or real ink).
- **D4. Speed.** Fill the whole grid at your normal pace, switching tabs
  as you like, then CHECK straight after the last letter.
  *Expect:* the pen never lags; a tab tap during this still switches
  within a second or so; CHECK takes seconds, not 39 s.
- **D5. REVEAL** an entry with some squares inked and some empty.
  *Expect:* every square of it grey, your ink gone only there, the clue
  list and your clue lines still showing.
- **D6. Solve.** *Expect:* as M5.
- **D8. Numbers and clues (new).** As M8 to M10 on the Midi. Also: tap a
  number whose clue is in the list not on show.
  *Expect:* the dialog shows its clue anyway; the list on show doesn't
  change. A clue tap outlines the clue of the list on show. Switch lists:
  the band stays. Your grey lines through ticked clues are untouched.
- **D9. The eraser on the band (new).** Erase one side of a band with
  the eraser, then tap another clue and back, or CHECK.
  *Expect:* the side comes back with the next write. (The eraser can
  erase the plugin's lines; a band can't be protected, so it repairs
  itself.)
- **D10. The theme (new).** On a Midi made with this build:
  *Expect:* under the title, "Theme: … · by …". On a day whose NYT grid
  has a picture over it (like 11 December's handbags), the picture shows
  over the grid in greys from the start, a second or two after the clues;
  writing, CHECK and REVEAL work as usual and leave it alone. Only a new
  note gets it. *To see it on 11 December's Midi:* first delete (or move
  out of the folder) Document/Games/Daily Puzzles/2026-12-11/Midi.note,
  then Puzzles → Another day → tap the date → 11 → Midi. The log shows
  `theme picture` with `"placed":true,"layers":2` (or why not).
  *Changed:* the picture goes in twice, one over the other, so the bags
  are darker than on build 1117 (you found them "a little too
  transparent"); the grid lines should still show through.
- **D7. Circles and grey squares.** On the first Mini or Midi made
  with this build whose NYT grid has circled or grey squares (the NYT
  app shows them):
  *Expect:* each circled square has a grey ring inside its frame, under
  its number; each grey square a light grey fill. Writing and CHECK work
  in them as in any square. The log's "today's Midi is …" line counts
  them (`circled`, `shaded`).

## K. The Crossword (new)

The NYT's daily crossword: 15×15 on weekdays, 21×21 on Sundays. A grid
page, then one clue page (Sunday: one or two). Puzzles with a square of
more than one letter (some Thursdays) aren't playable yet.

- **K1. Today's Crossword.** Tap it (a Sunday is the bigger test).
  *Expect:* within a few seconds the note opens on the grid page, in
  `Document/Games/Daily Puzzles/<today>/Crossword.note`: the title, the
  grid as wide as the page (weekday squares about 10 mm, Sunday's about
  7 mm with smaller numbers), "The clues are on the next page…", REVEAL
  and CHECK. The dialog ends "The clues are on the next page." This is
  the first use of adding pages to a note: if the dialog says the clue
  pages couldn't be added, or the note opens on a clue page, Write log
  now (`clue page not added` has the device's code; `grid page` says
  where the grid was).
- **K2. The clue page.** Swipe or tap to the next page.
  *Expect:* "Across" then "Down" in three columns, a box before each
  clue, the title at the top and "Clues" (Sunday: "Clues 1 of 2") at the
  right. Text fits its column, nothing cut off at the bottom. Tick boxes
  with the pen: they stay as ink (no grey lines on this page). Dots or
  taps here do nothing.
- **K3. Numbers.** On the grid, tap a square's number.
  *Expect:* as M8: the band, then a dialog with its clue(s). On Sunday's
  small squares, say whether the number is easy to hit and whether
  writing a letter ever brings up a clue by mistake.
- **K4. Writing room.** Write a few answers, Sunday too.
  *Expect:* letters fit the squares under the numbers. Tell me if the
  squares feel too small.
- **K5. CHECK** with a few right and one wrong.
  *Expect:* as M1 ("Is this what you wrote?" a 15- or 21-wide grid),
  then crosses and slashes. Say how long it takes on Sunday (the log's
  CHECK line has the time).
- **K6. Reading ahead.** Fill a good part of the grid at your pace, then
  CHECK.
  *Expect:* the pen never lags; CHECK takes seconds.
- **K7. REVEAL** a square and an entry.
  *Expect:* as M4; the REVEAL screen says Crossword and lists every clue.
- **K8. Again, and another day.** Tap Today's Crossword again; then
  Another day → a weekday → Crossword.
  *Expect:* the same note reopens (no second clue page); the other day's
  note is made in its own folder.
- **K9. From a PDF**, tap Today's Crossword when it isn't made yet.
  *Expect:* as P4.

## W. Wordle

- **W1. A real word** in row 1, CHECK.
  *Expect:* "Is this what you wrote? Row 1: WORD"; *Check it* prints it
  in its squares as black capitals on dark grey (right place), light grey
  (elsewhere in the word) or white; your ink in that row goes; the
  keyboard's keys shade.
- **W2. A non-word** (XXXXX or BCDFG) in the next row, CHECK.
  *Expect:* no question about that row, and: "Row N was read as XXXXX,
  which isn't in the NYT's word list, so it wasn't counted (no guess
  used). If you wrote another word, it was misread: erase it all and
  write it again, one clear capital in each square." Its ink stays; no
  greys; keyboard unchanged. It takes a few seconds longer (each square
  is read again).
- **W3. A misread real word (new).** Write a real word with one letter
  written sloppily (an E like an F, an S like a 5 or a G). CHECK.
  *Expect:* most often the question shows the word you meant: each
  square is read again and, if exactly one way of taking the readings is
  in the NYT's list, that is the reading. If the question shows a word
  you didn't write, tap *Fix it* and rewrite it.
- **W4. CRESS** (5 December's answer) or any word you know the NYT
  takes.
  *Expect:* taken. If it is refused, note exactly what the message says
  it was read as.
- **W5. An unclear letter.** Write an I or L that looks like a 1.
  *Expect:* settled by the list when only one of I, L or Y makes a word;
  otherwise `Row N: read "PL?NT", not five letters…`.
- **W6. Half a row** (four letters), CHECK.
  *Expect:* `Row N: read "PLAN·", not five letters. Fix it and CHECK
  again.`; nothing printed for it.
- **W7. Offline CHECK** with a non-word.
  *Expect:* refused at once (the kept list is used, no waiting).
- **W8. Rows after solving.** Solve, then write in the next row, CHECK.
  *Expect:* "Solved in N!" and a line that rows after the solving row
  aren't scored.
- **W9. Guesses written ahead (changed).** Write guesses in three rows,
  then CHECK three times.
  *Expect:* each CHECK takes the next row only: it is asked about,
  printed and shaded; the dialog ends "One guess per CHECK: rows 2, 3
  wait. Tap CHECK again for the next." The waiting rows keep your ink.
- **W10. Out of guesses (changed).** On a day you don't mind losing.
  *Expect:* after the sixth guess misses: "Out of guesses. The word was
  …". There is no REVEAL: on a Wordle page made before this build, its
  REVEAL button says so.
- **W13. HARD MODE (new).** On a Wordle made with this build (today's
  note made before the update keeps REVEAL), tap HARD MODE before your
  first guess.
  *Expect:* the button turns dark with "ON", and a dialog says the rules.
  Write a guess that ignores what the last guess showed, CHECK: "Row N
  (WORD): hard mode. 2nd letter must be X. It wasn't counted…" or
  "Guess must contain X." (the NYT's words); its ink stays. Tap HARD MODE
  again: off, no dialog. After a guess is printed, tapping it while off
  says "Hard mode can only be turned on before your first guess is
  checked."
- **W11. An older Wordle** from its note (e.g. 5 December's, in
  `Note/SupernotePuzzles/` or the Daily Puzzles folder), CHECK.
  *Expect:* it downloads that day's puzzle again if the update cleared
  it, then checks as usual.
- **W12. Writing over a printed row.**
  *Expect:* ignored: a printed row counts as its word.

## C. The Minute Cryptic

- **C1. Hint buttons.** Tap each hint button (DEFINITION, INDICATOR,
  FODDER…).
  *Expect:* the hint at once, with its part of the clue in bold and
  hints used against par. Seeing the same hint again doesn't count again.
- **C2. A wrong answer**, CHECK.
  *Expect:* "Is this what you wrote?", then a cross under the boxes, and
  the hints not seen yet named ("Tap DEFINITION or FODDER for a hint.").
- **C3. REVEAL** after writing a letter in the next box.
  *Expect:* "Reveal a letter? It counts toward par." On Reveal: a grey
  capital in the box, your ink in that box gone, earlier revealed letters
  still there.
- **C4. The anagram wheel.** Write letters on the dots, then CHECK.
  *Expect:* the wheel is ignored; only the boxes are read.
- **C5. Solve.** *Expect:* "Solved! …par…", your letters printed black,
  revealed ones grey, a tick under the boxes. REVEAL now says it's solved.
- **C6. An older Minute Cryptic after an update** (if one is on the
  device): CHECK.
  *Expect:* "This puzzle's kept copy is gone (an update clears the
  plugin's folder), and only today's puzzle can be downloaded." (The
  Minute Cryptic's archive needs an account.)

## X. Across the games

- **X2. On an ordinary note**, tap where CHECK would be.
  *Expect:* nothing happens and nothing is logged. (X1, the menu's CHECK
  this puzzle, is gone: the page's CHECK does it.)
- **X3. A tap while CHECK runs.** Tap CHECK twice quickly.
  *Expect:* one CHECK; the second tap is ignored while the first runs
  (known: nothing says so on the page; the log has `busy` or
  `dropped`).
- **X9. A result dialog closed another way (new).** Tap CHECK; when its
  result dialog shows, close it without OK (tap outside it, or press the
  Puzzles button), then go straight to a new game from Play and tap its
  buttons. Also: close a result dialog that way and tap REVEAL.
  *Expect:* the buttons answer at once. (Build 1112: after a Wordle
  CHECK's dialog, a new Mini's buttons did nothing for minutes.) If a
  button still seems dead, Write log now: the log now says `dropped` and
  for how long.
- **X4. Undo after CHECK.** *Expect:* known limit: CHECK's own writes
  can't be undone with the Undo button.
- **X5. Moving or renaming.** Move a game note to another folder and
  CHECK it.
  *Expect:* CHECK still works (pages are known by their template). Play
  then makes a new note for that day, because it looks in the day folder.
- **X6. Deleting a game note**, then Play that game.
  *Expect:* a new note, fresh (no marks).
- **X7. After an update** (install a newer build mid-day): open Puzzles
  (it asks for access only if it was reset), then CHECK on each of
  today's games.
  *Expect:* each re-downloads its puzzle and checks. Hints and reveal
  counts start again (progress isn't kept across updates, as agreed).
- **X8. The log.** After everything, Write log now and skim it.
  *Expect:* no answers, guesses, clues, hints, word-list words, document
  names or web addresses: only counts, times and statuses.

## Known and expected (so they don't puzzle you)

- The first download of a session takes about 10 s.
- A tap during a running CHECK or REVEAL is ignored.
- Ink outside squares and boxes isn't read (the Minute Cryptic's wheel,
  notes in the margin).
- Progress (hints used, reveals, confirmed words) isn't kept across an
  update; the pages and your ink are.
- A pen tap on a dialog's button can leave a dot on the page under it; a
  finger leaves none.
- Ink in the clue panel stays where it is when the Midi's lists switch
  (not built: you said you don't need it).
- A dot-sized mark written on a clue's words or a grid number counts as
  a tap there (an i's dot, a full stop); a whole letter or word doesn't.
- The band is a grey frame, not a fill, so it never covers your letters.
  The eraser can take a side off; the next write puts it back.
- Removing your pen ticks can leave a faint copy on screen until the
  page is redrawn (closing and opening the note does it).
- Circles and grey squares show on puzzles made with this build or later.
  A note made before keeps the page it was made with (today's Midi of 10
  December has no circles).
