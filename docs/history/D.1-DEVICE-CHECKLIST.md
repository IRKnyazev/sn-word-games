# D.1 device test: games in Documents, Puzzles in documents (about 15 minutes)

What's new:

- **New games go in `Document/Games/<date>/`**: `Mini.note`, `Midi.note`,
  `Wordle.note`, `Minute Cryptic.note`, one folder per day. Notes made
  before stay in `Note/SupernotePuzzles/` and still play.
- **The Puzzles button shows in the document reader** (PDF, EPUB…) too.
  Play makes or opens the game's own note; it never changes your document.
- **The menu is short**: Play (the four games, CHECK this puzzle) and
  Setup (NYT token), with Show log and Write log now. The test screens and
  the sample Mini are gone. Nothing on the device is deleted.

A game you already started today opens from the old folder (that's
expected). For steps 3 and 4 use a game you haven't opened today, or do
them tomorrow.

1. Install the newest green CI build from the `documents` branch
   (Artifacts, don't unzip, Add Plugin), restart.
2. Open any note, tap **Puzzles**. Is the menu just Play and Setup, with
   Show log and Write log now under them?
3. **From a document:** open a PDF or EPUB. Is there a Puzzles button in
   its toolbar? Tap it, then a game you haven't opened today. Write down
   what happens: the game opens, or a dialog (what does it say?).
4. **From a note:** open any note, Puzzles → the same game. Does it open?
   In the file manager, is it in `Document/Games/<today>/`?
5. Play it a little: CHECK and REVEAL (and, on a Midi, ACROSS/DOWN; on a
   Minute Cryptic, a hint) work as before?
6. Puzzles → the same game again: the same note opens, no second copy.
7. Back in the PDF, Puzzles → that game again: does the note open from
   there now that it exists?
8. In the PDF, tap where CHECK sits on a game page: nothing happens.
   Puzzles → **CHECK this puzzle**: it says the page is not a puzzle (or
   that it can't tell which note is open).
9. Open an older game note in `Note/SupernotePuzzles/` and tap CHECK: it
   still works.
10. Puzzles → **Write log now**; upload `log.txt`. Say what step 3 showed,
    and anything that felt slower or faster than before.
