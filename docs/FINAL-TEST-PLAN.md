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

---

## S. Setup and the menu

- **S1. Install.** Add Plugin with the new build, restart. Open a note,
  tap Puzzles.
  *Expect:* it asks for file access and network access (an update resets
  both). The menu shows Play (Today's Mini, Midi, Wordle, Minute Cryptic,
  CHECK this puzzle, Open puzzles folder), Setup (Import NYT token, Forget
  NYT token), Show log and Write log now.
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
  *Expect:* the same note reopens, with your ink; no second note.
- **P3. The Midi's clues.** On a new Midi:
  *Expect:* the Across list is printed in the panel within a couple of
  seconds. If it isn't, a dialog says "Tap ACROSS or DOWN to show the
  clues." (before, this message was lost).
- **P4. From a PDF.** In a PDF, tap Puzzles → a game you already opened
  today.
  *Expect:* its note opens. For a game **not** made yet today:
  "Couldn't make the game from here: the Supernote makes new notes only
  while a note is open. Open any note, then Puzzles → Play." (The
  Supernote refuses to make notes from the document reader.)
- **P5. Two taps.** Tap two games quickly one after the other.
  *Expect:* the second says "Busy with …. Try again in a moment."
- **P6. Offline, today's already downloaded.** Wi-Fi off, tap each game
  you opened in P1. Then again with Wi-Fi on but no internet (e.g. a
  phone hotspot with its data off), if you can.
  *Expect:* each opens at once, no question. (Build 1112 waited 20 s for
  the NYT before opening today's Mini or Midi.)
- **P7. Offline, Mini or Midi not downloaded today** (do this tomorrow
  morning before opening it, or on a day you haven't opened it). Wi-Fi
  off, tap Today's Mini.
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

- **M1. Write and CHECK** a few right answers and one wrong letter.
  *Expect:* "Is this what you wrote?" with the grid as read, one line per
  row (■ for black squares), and "Read two ways:" for squares the Across
  and Down words read differently. *Fix it* changes nothing; *Check it*
  puts a tick or a cross in each clue's box and a slash across the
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
- **M7. Dialog closed without an answer.** Tap CHECK, then leave the
  "Is this what you wrote?" question for over 2 minutes (or close it).
  *Expect:* "The question closed without an answer, so nothing was
  checked. Tap CHECK again."
- **M8. Tap a number in the grid (new).** Tap a square's printed number,
  once with the pen and once with a finger. Try a number that starts both
  an Across and a Down, and one that starts only one.
  *Expect:* within a few seconds a grey band appears just inside the
  border of that number's squares (both words, if it starts two), then a
  dialog with each clue that starts there, e.g. "1 Across (5)" and the
  clue. OK closes it (a finger on OK leaves no dot). The pen's dot on the
  number is gone. Tap the same number again: the dialog again, the band
  stays.
- **M9. Tap a clue in the list (new).** Tap a clue's words (not its box).
  *Expect:* its squares get the grey band, no dialog; any other band
  goes. Tap the same clue again: the band goes. Tap another clue: the
  band moves there.
- **M10. The band and the rest (new).** With a band on, write in its
  squares, CHECK, REVEAL a square in it, tap CHECK with the pen.
  *Expect:* the band stays through all of these and doesn't change what
  is read (the band isn't ink). When the grid is solved, the band goes.
  Writing a letter in a square never brings up a clue: only a dot-sized
  tap on the number does. If one does, say which letter and square.

## D. The Midi

- **D1. Tabs.** Tap ACROSS, then DOWN, then ACROSS quickly.
  *Expect:* the panel shows each list in turn and ends on the last one
  tapped; no pen dots left on the tabs.
- **D2. Your clue ticks.** Tick a clue's box with the pen.
  *Expect:* a grey line through that clue's number and text. Switch tabs
  and back: still there. Tick the box again, or erase the line: the line
  goes.
- **D3. CHECK** with a mix of right and wrong answers.
  *Expect:* as M1; CHECK's tick or cross sits in the box, and your grey
  line through a clue stays.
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
- **D7. Circles and grey squares (new).** On the first Mini or Midi made
  with this build whose NYT grid has circled or grey squares (the NYT
  app shows them):
  *Expect:* each circled square has a grey ring inside its frame, under
  its number; each grey square a light grey fill. Writing and CHECK work
  in them as in any square. The log's "today's Midi is …" line counts
  them (`circled`, `shaded`).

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
- **W9. Out of guesses** (on a day you don't mind losing).
  *Expect:* "Out of guesses. REVEAL shows the answer."
- **W10. REVEAL** (only when you're done).
  *Expect:* a screen with the answer; Back returns to the page with its
  letters as they were.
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

- **X1. CHECK this puzzle** from the menu on each game's note.
  *Expect:* the same as tapping CHECK on the page.
- **X2. On an ordinary note**, CHECK this puzzle.
  *Expect:* "This page is not a puzzle." (or Wordle / Minute Cryptic).
  Taps on an ordinary note's page do nothing and aren't logged.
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
  (asks for access again), then CHECK on each of today's games.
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
- Circles and grey squares show on puzzles made with this build or later.
  A note made before keeps the page it was made with (today's Midi of 10
  December has no circles).
