# Decisions log

Newest first. Each entry: date, decision, why, what was rejected.
Device results from the owner's Manta beat docs and other plugins' notes.
"Pending Pn" means the M0 probe will confirm or overturn it; M0 results
are recorded in the first entry below.

## 2026-12-14 — v1.0.0: open source and closed out

Evidence: the owner can't test any further and asked for the project to
be made ready for others ("make sure there are no dead features (nyt
cookie)… make sure that everything on the GitHub is safe to be shown
publicly").

- **Removed the NYT token import** (Setup → Import NYT token / Forget NYT
  token, the token store, `nyt-s.txt`). It was never sent and no game
  needs it. With it, the menu's Setup section is gone.
- **Removed the `X-Games-Auth-Bypass` header.** Checked on 2026-12-14: the
  Mini, Midi and daily Crossword feeds answer 200 without it, and the
  daily feed's JSON is byte-for-byte the same with or without it. Every
  request is now a plain GET with no extra headers.
- **Removed from the tree:** the raw device logs (`log.txt`, `logMO.txt`,
  `docs/m0-results/`), which held device paths and probe note names, and
  the unused probe-note writer. The per-milestone plans and device
  checklists moved to `docs/history/`. Mentions of where the owner lives
  and one past Wordle answer were taken out of the docs and comments.
- **Added:** a README for players, a LICENSE (MIT; the fonts stay under
  the OFL), CONTRIBUTING, SECURITY, a CHANGELOG, and issue templates. A
  bug report must attach the plugin's `log.txt`.
- **Version 1.0.0**, tagged `v1.0.0`, so CI publishes the `.snplg` as a
  GitHub Release.
- **Not tried on a device:** the daily Crossword, the Another day calendar
  and the darker theme picture (builds 1118–1119). The README says so.
- **Kept in git history:** the removed logs, screenshots of the M0 probe
  pages, and the owner's country in a few old doc lines. Nothing in it is
  a secret: no cookie, token or email was ever committed (checked).

## 2026-12-13 — The NYT daily Crossword: a grid page and clue pages

Evidence: the owner asked ("AND the crossword puzzle needs to be
implemented!!!") and chose the layout and Sunday when asked. The daily
feed comes by date with the Mini's header, no token: the same v6 shape
(15×15 with about 70 clues; Sunday 21×21 with 140).

- **Decision:** a third grid kind, `daily`, played by the Mini's engine
  (feed, CHECK, REVEAL, number taps, band, printed answers). Its note,
  `Crossword.note` in the day's folder, has a grid page and clue pages.
  - Grid page: the grid as wide as fits (1720 px: 114 px squares for
    15×15, 81 px for 21×21; numbers 24 px, 20 px in squares under
    100 px), REVEAL and CHECK, a line saying where the clues are.
  - Clue pages: Across then Down through three columns, a box before
    each clue; the largest of three sizes that fits one page (two for a
    grid over 300 squares).
  - The clue pages go in with `insertNotePage` before the note is
    opened. As where an added page lands isn't documented, the grid page
    is found by its template and opened.
  - A clue page's template is named by date (`xwclues-<date>-p1-…`), so
    it is never taken for the puzzle's page: CHECK's and REVEAL's spots
    and taps there do nothing.
- **Not yet:** ticks on the clue pages stay as ink (the Midi's grey lines
  would need CHECK to read another page); squares with more than one
  letter (some Thursdays) are refused as on the Mini.
- **Found by a test:** today's-puzzle code took the date from the id by
  stripping "nyt-" and "midi-", which gave "daily-2026-…" for the
  Crossword. It now uses `puzzleDate`.
- **Rejected:** a one-page Midi-style panel (the owner chose the clue
  page); weekdays first.

## 2026-12-13 — Another day: a calendar; darker theme picture

Evidence: build 1117 on the owner's Manta: the handbags showed ("they
are just a little too transparent"); and "make the puzzle plugin
dashboard more user friendly for choosing previous puzzles. maybe a
calendar should pop up where the date is clicked from which crosswords
and wordle can be played".

- **Decision:** Earlier day's Day before / Day after become Another day:
  the date as a button; tapping it lays a month calendar over the menu
  (« Year, ‹ Month, Month ›, Year »; weeks from Sunday; days after today
  can't be picked; back to August 2014, when the Mini began). Under the
  date: Mini, Midi and Wordle. Wordle by date was already fetched for
  recovery; it now also starts a note in that date's folder. Not the
  Minute Cryptic: its archive needs an account. The calendar is a view
  over the menu, not a native modal (untried on the Supernote).
- **Found:** the NYT's bags are 45% opaque (the handles 70%), so over
  white on e-ink they come out light grey. **Decision:** the picture
  goes in twice, one over the other (about 70% opaque, grid lines still
  showing). **Rejected:** recolouring the picture (needs a PNG decoder
  on the device: more code than the gain).
- **Next (owner, same message):** the NYT daily Crossword, as a grid page
  and clue page(s), Sunday's 21×21 included (owner's choice of layout).
  It comes by date with the Mini's header, no token.

## 2026-12-13 — Earlier day: play a past Mini or Midi

- **Decision:** the menu gets an Earlier day section: Day before, Day
  after, the date, and Mini and Midi buttons. It starts at yesterday and
  goes back up to 60 days. *(Replaced the same day by the calendar,
  above.)* A button plays that date's puzzle the way
  Today's does: the copy kept on the Supernote, else the NYT's for that
  date (fetched by date, no token, as recovery already does). The note
  goes in that date's folder; a note already there is reopened as it is.
  Why: the owner wanted to test the theme picture on 11 December's
  handbags Midi ("yes let me test the handbag midi"), and the picture
  goes only on a new note.
- The log has the date and whether the puzzle was kept or fetched; a feed
  for another day is refused.
- **Rejected:** typing a date (the menu is finger-only and has no text
  field); a calendar (more screen than a test needs); adding the picture
  to a note that already exists (it can't tell a page that never had one
  from one where the owner erased it).

## 2026-12-13 — Build 1115 test round: the fixes, HARD MODE, themes; packs dropped

Evidence: the owner's run of FINAL-TEST-PLAN on build 1115 (six logs,
photos) and their notes.

- **Packs: dropped.** The owner bought the Midi packs and will play them on
  the phone ("Let's forget about packs. I just want to close out this
  project soon."). They are paid content outside the subscription, listed
  from a catalog on a1.nyt.com; nothing was built for them.
- **Found (S1):** an update kept the permissions; uninstalling reset them.
  The code asks whenever one is missing, so nothing changes; SDK-NOTES and
  the guide say both have been seen.
- **Decision (the band):** one 3 px grey line a side, just inside the
  squares (was two 4 px lines: "too thick"). The eraser can erase the
  plugin's lines and a layer can't be set (813), so the band repairs
  itself: an entry counts as outlined while 3 of its 4 lines are there,
  and the next write draws it whole. It goes at CHECK once its entry is
  right ("the band stays even if the answer is correct"). A write that
  moves it is followed by one that removes nothing, so the whole screen
  redraws (build 1115 showed half the old frame and half the new).
  **Rejected:** the band as a picture (whether the eraser spares
  pictures is untested).
- **Decision (quick clue taps):** a number or clue tap that comes while
  another runs waits (the latest only), as the Midi's tab taps do; each
  outline write also takes off the dots of taps let go on numbers and
  clues (build 1115 left ten).
- **Decision (Mini clue ticks):** the Mini takes pen ticks in clue boxes
  as the Midi does ("make the mini behave more like the midi"): at CHECK
  the tick goes and a grey line runs through the clue, remembered by the
  white hairlines in the margin; ticking again or erasing the line
  unticks it. The first Midi pages (every clue printed) get the same. A
  pen tap's dot alone in a box is not a tick.
- **Decision (Midi reopen):** a reopened Midi keeps its list; it isn't
  laid in again. Read right after opening, the page showed no marks, and
  laying the list in again doubled them ("22 of 11", then "33").
- **Decision (Play from a PDF):** when the Supernote won't make a note
  (102: none is open), the newest game note of the last two weeks is
  opened first, then the new note is made ("so that everything works from
  anywhere"). The log names its game and how many days back. With none,
  the dialog says to open a note.
- **Decision (Wordle):** one guess per CHECK: the first row written since
  the last print is read; rows written ahead wait, unread, and the dialog
  says so ("only the first one should be submitted"). No REVEAL ("the
  answer should be revealed either when guesses ran out or when the
  correct word is guessed"): after a sixth miss the dialog shows the word
  (never logged). New pages (version 3) print HARD MODE where REVEAL was:
  the web game's rules against the guess before (a letter in the right
  place stays; every letter shown in the word is used as often), its
  messages ("2nd letter must be R", "Guess must contain E"); a guess
  that breaks them isn't counted. It can be turned on only before the
  first guess is printed, off at any time. It is on while our picture
  (dark, "ON") covers the button, so the page keeps it across updates.
  On older pages REVEAL says Wordle has none now.
- **Decision (menu):** CHECK this puzzle is gone ("redundant"); the page's
  CHECK does it.
- **Decision (themes):** a Midi's theme name (the feed's `title`) prints
  under the title: "Theme: … · by …". The picture the NYT lays over the
  grid from the start (`overlays.beforeStart`, an asset numbered from 1,
  e.g. 11 December's handbags) is downloaded once and placed over a new
  note's grid as a picture, the board's viewBox laid square on square.
  Pictures keep their transparency and ink draws above them; no write
  takes it for one of its marks. Only https://static01.nyt.com/sp-media/
  is fetched, and the address is never logged; the file is named by a
  hash of it. `afterSolve` pictures are left out (they show the answers).
  **Rejected:** decoding the PNG on the device and drawing it into the
  page (no inflate on the device, and a 1596 px picture would be slow).
- **Known (D3):** removing the owner's tick strokes can leave a faint copy
  on screen until the page is redrawn (SDK-NOTES); asked the owner
  whether reopening the note clears it.

## 2026-12-10 — Crossword helpers: a number's clue, the chosen clue outlined, the folder

Asked for by the owner after build 1112 ("if i click on a number on the
grid a pop up should appear with the clue too (it is sometimes hard to find
the correct clue or the place to write the answer)", "have the cross word
grid get shaded for a selected clue"), and the Puzzles folder option asked
for earlier. Notes beside clues that follow their list: dropped ("I dont
need notes beside clues though you can skip that").

- **Decision (taps where the owner writes):** above the buttons, only a
  dot-sized tap counts: the pen strays at most 12 px from where it
  touched (a finger 24 px), moves included, so a letter, even an O that
  ends where it began, never does. Moves are looked at only while such a
  tap is under way. Off a Mini's or Midi's note it's silent and unlogged
  (it may be the owner's writing). On one, the page is looked up; only a
  square's printed number (its corner, with a margin) or a clue's words
  (not its box) answer.
- **Decision (a number):** its entries (Across and Down if it starts both)
  are outlined, then a dialog shows each clue with its length ("1 Across
  (5)"). The dialog text isn't logged; the log has the number and entry
  ids. Tapped again: the dialog again, the outline stays.
- **Decision (a clue):** outlines that entry alone; the same clue again
  takes it off. On a Midi with one list at a time both lists print in the
  same place: the list on show decides.
- **Decision (the outline):** a grey band just inside the entry's squares,
  two 4 px lines a side 3 px apart (so each is told apart when read
  back), clear of the printed numbers. Not a fill: a fill would cover the
  owner's ink. The band is read back from the page, like the reveal
  triangles, so CHECK, REVEAL, tidying and the list switch keep it; a
  solved grid drops it. Only line marks are written (the Midi's list
  pictures stay).
- **Decision (redraw):** as the list switch: a pen tap's dot (under 24 px,
  within 24 px of where the pen touched) goes first in a small write,
  then the outline in a write that removes no stroke, then the dialog
  (guide §12). The dot of a dialog's OK isn't tidied (as before: it could
  be the owner's own ink); a finger on OK leaves none.
- **Decision (folder):** Play → Open puzzles folder closes the view and
  opens Document/Games/Daily Puzzles (or Document/Games before any day
  there) in the file manager with `FileUtils.openFilePath`, whose typing
  says "Open file path in file manager". Untried on a folder: if it
  answers false or fails, a dialog over the page says where the folder
  is.
- **Rejected:** a tap anywhere in a square to choose its entry (a dot in
  a square is more often writing); a popup for a clue tap (the clue is
  already on the page); switching the Midi's list on a number tap (the
  dialog shows the clue either way).

## 2026-12-10 — Build 1112 Mini and Midi: dead buttons, circles, a 20 s wait

Evidence: log-session-2026-12-10-133613.txt (Mini and Midi), the earlier
log-session-2026-12-10-120443.txt, a photo of the solved Midi, and the
owner: "mini buttons were not responding at first, the midi was missing a
key part of the crossword - today there were circles around some letters
which were needed for many clues … the biggest issues were the mini not
behaving at first, and a missing part of the cross word drawing".

- **Found (dead buttons):** a new Mini was made and opened at 12:02:43;
  for the next two minutes no tap reached the log at all, not even as
  "ignored", and the read-ahead read nothing. Later the Mini's first tidy
  removed 16 pen dots from its buttons. The last tap before was a Wordle
  CHECK (12:00:44) whose result dialog the tap handler **waited on** with
  no time limit, holding the page-button claim. A dialog closed some other
  way may never answer (guide §21), and while the claim was held every
  tap was dropped without a line (for up to 3 minutes, the stale limit),
  and the read-ahead (which checked the claim without that limit) stayed
  off until the next tap. This fits everything in the log; that the
  Wordle dialog was closed without OK is inferred, not seen.
  **Decision:** nothing waits on a one-button dialog: page buttons show
  their result (CHECK, a hint, a tab's error, REVEAL's error) and Play
  runs show their note over the page without waiting for OK
  (`sayOverNote`). A tap that comes while another is handled is logged on
  a game note ("dropped: the tap before is still being handled", with how
  long), so a dead page shows why. The read-ahead honours the stale limit.
  Two-button questions still wait (they need the answer), up to their
  2 minutes.
- **Found (circles):** the NYT feed marks a lettered square's `type`: 1
  plain, 2 circled, 3 grey (4, outside the grid, isn't used by the Mini
  or Midi). We read only `answer`, so today's Midi had no circles, though
  its clues needed them. Two independent open converters read the codes
  this way (xword-dl marks every non-1 type as circled; nytxw_puz names 2
  circled, 3 grey). **Decision:** circled squares get a grey ring inside
  the frame (under the number, NYT style) and grey squares a light fill
  under the frame, on the Mini and the Midi. The log gives counts only.
  Notes already made keep their page; the change shows on new puzzles.
- **Found (wait):** every Today's Mini or Midi asked the NYT first and
  fell back to the kept copy, so with Wi-Fi on but no internet each tap
  waited 20 s before opening the copy already on the Supernote.
  **Decision:** when today's is kept it opens at once, with no download.
  A kept feed already won over a new one, so nothing else changes.
- **Asked for:** ink in the clue panel kept with its list (Across or
  Down) when the tabs switch; the grid shaded for a chosen clue; tapping
  a number in the grid shows its clue. The last two were built next (the
  entry above); the first was dropped by the owner.

## 2026-12-10 — Build 1112 results: CRESS, the list helps reading, offline Mini

Evidence: log-session-2026-12-10-120443.txt (Wordle part) and the owner:
"the word "cress" is not in the supernotes wordlist even though it was the
actual answer to a wordle a few days ago … this is very bad - you need to
research better to find the right wordlist … if i try to open todays mini
without internet and havent openend todays mini yet, then yesterdays is
open - this is not handled gracefully - a popup should warn me and give me
options."

- **Measured:** the list downloaded on the device (page 154,857 chars,
  script 2 of 34 at 350,539 chars, 14,855 words, 663 ms). The same files
  fetched from the cloud the same day have exactly those lengths. In them
  the game's "Not in word list" check is `yd(guess, solution, r.l)` with
  `r` the module holding the one array of 14,855 words, and `cress` is in
  it; our parser keeps it. So the
  list was the right one and CRESS was **misread**: in the log, row 1 was
  read as a word once (XXXXX, the checklist's test, refused), then three
  times square by square (2, 4 and 5 letters): the whole-row read didn't
  fit, and letters read alone have no word around them. WordleBot wasn't
  needed: the game's own check settles which list counts.
- **Decision:** the list helps reading. When a full row isn't in the list
  (and isn't the answer), or has an unclear look-alike (a "1" may be I, L
  or Y; a "/" X or Y), each square is read on its own as well, and if
  exactly one way of taking the readings (the word's letter or the
  square's) is in the list, that is the reading. It is still shown in "Is
  this what you wrote?" before it counts. Only letters the recogniser
  actually read are tried; the answer never chooses. Costs up to five
  more recognition calls (about 3 s), only on such rows. Logs say
  "settled by the word list" with counts, never letters.
- **Decision:** the refusal says plainly that a real word was most likely
  misread: "Row N was read as WORD, which isn't in the NYT's word list,
  so it wasn't counted (no guess used). If you wrote another word, it was
  misread: erase it all and write it again, one clear capital in each
  square."
- **Found:** Today's Mini offline opened the newest kept Mini (9
  December's) and said so only in the menu's result line, which was
  already closed. **Decision (owner):** offline (or any failed download),
  today's kept copy opens as usual; an older one is offered in a dialog
  first: why, which day is the newest here, and how to get today's, with
  **Open (weekday)'s** / **Not now**. Not now opens nothing and the menu
  says so. Same for the Midi. Wordle and the Minute Cryptic go by the
  device's date and already stop with a message in the open menu.
- **Found:** the same lost line hid "Tap ACROSS or DOWN to show the clues"
  on a new Midi and "Made …; open it from …" when a note wouldn't open.
  **Decision:** both are shown in a one-button dialog over the note.
- **Review fixes:** after a failed download the list isn't tried again
  for an hour when the page was no use (six hours when the scripts held
  no list), so CHECK doesn't fetch the page every time; a network failure
  is still tried again at once. Script addresses may carry a query
  string. The log says when the 4 MB cap stopped the search. A row with a
  square that read as nothing alone isn't read again. The offline dialog
  advises Wi-Fi only when nothing answered.
- **Owner:** a final test plan inferred from the whole project:
  [FINAL-TEST-PLAN.md](FINAL-TEST-PLAN.md).
- **Later (owner):** a Puzzles menu option to open the puzzles folder.

## 2026-12-10 — Wordle: a guess must be in the NYT's word list

Owner: "on the Supernote I can submit words that are not accepted on the
real game. Add a step of logic that checks if an attempted guess is a word
from the wordlist before accepting it!" This replaces 2026-11-29's "No
guess is refused".

- **Found (measured from the cloud, 2026-12-10; nothing kept):** the web
  game's list isn't a dictionary and isn't fetched from an endpoint. It is
  one array of 14,855 five-letter words inside one of the game's script
  chunks (about 350 KB, second to last of the page's 34 scripts). The
  game's rule: a guess is taken if it is the answer or in that array,
  else "Not in word list" and no guess is used. The page and its scripts
  answer 200 to the device's own request headers. The NYT's list is its
  own (Josh Wardle's, enlarged in 2022, edited since), so no open word
  list would match it.
- **Decision:** the device downloads the list from the game's own page
  and scripts and keeps it in the plugin's private folder, beside the
  feeds (`nyt/wordle-words.json`). Never in shared storage, never in the
  repo, never logged: logs give its size and the download's counts.
  - Today's Wordle downloads it when there is none or it is more than 7
    days old. CHECK downloads it only when there is none. Nothing asks for
    a permission: without network access, what is kept is used.
  - The scripts are searched from the page's end, the chunk it came from
    last time first; at most 4 MB of script. The longest array of 10,000
    or more five-letter words is the list. If the files held none, no new
    download is tried for 6 hours; after a network failure, at once.
  - CHECK takes a guess if it is the answer, in the list, or already
    printed (a list change never takes back a counted guess). One that
    isn't taken isn't asked about in "Is this what you wrote?", isn't
    scored or printed, keeps its ink, and doesn't use a guess. The result
    says: "Row N: read as WORD, which isn't in the word list, so it wasn't
    counted. Erase it and write another word (or rewrite it if it was
    misread)." The other rows are scored as usual.
  - Without a list (never downloaded), every guess is taken as before, and
    the question before CHECK adds that they weren't checked against it.
  - A refresh that fails keeps the old list.
- **Rejected:** committing a copy of the list (NYT content; it changes);
  an open word list (would refuse words the NYT takes, and take words it
  refuses); refusing every guess without a list (the game would stop
  working offline on a fresh install).

## 2026-12-09 — Reading a crossword ahead of CHECK

Owner: "yeah can you make this faster? maybe a background read should be
done every x time period so that it is already cached for check? i dont
know if this is a good idea, just a suggestion." (About build 1107's first
CHECK of a full Midi: 77 recognition calls, 38.9 s; a CHECK of ink
already read took 1.1 s.)

- **Found:** a read "every x time" can't run: a JS timer doesn't fire
  while the plugin's view is closed (build 1073), and it is closed while
  the owner writes. But every pen lift reaches the plugin, in any app,
  through the motion listener that finds page-button taps.
- **Decision:** on a Mini or Midi, when the pen lifts in a square that
  shares no entry with the square of the lift before (the owner has moved
  on to another word), the page is read as CHECK reads it and each
  reading is kept in memory (the cache from build 1106). That read covers
  only words with ink in every square, none through the square now being
  written, and no square on its own in a word it leaves. CHECK then reads
  only ink that changed since: with the grid read ahead, about one word.
  - It gives way to everything else: a tap or a menu action stops it after
    its current recognition call (about 0.6 s at most) and then runs; none
    starts while a tap or run is going.
  - Off a crossword note it looks at the open note at most every 30 s,
    reads nothing and logs nothing. Its log lines are counts.
  - Not known yet: whether reading while the owner writes slows the pen or
    the screen. The device checklist asks.
- **Rejected:** a timer (doesn't run); reading after every pen lift (a
  word read again for each letter); reading only after an ACROSS/DOWN tap
  (the Mini has none, and a grid solved on one list would get no help).

## 2026-12-09 — Build 1107 results; crossword REVEAL prints the letter in grey

Evidence: log-session-2026-12-09-210412.txt and the owner: "it works
great. the last thing is that reveal on the cross words should fill in a
square grey like the minute cryptic."

- **Measured (build 1107):** a solved Mini with 2 revealed squares was
  printed in one write (50 ink strokes off, 868 ms) and redrawn by the
  hairline write. A repeat Midi CHECK with nothing changed took 1.1 s
  (no recognition calls, 117 marks kept); one changed answer took 5.2 s.
  Still slow: the first CHECK of a full, unsolved Midi made 77
  recognition calls (38.9 s), then wrote 118 marks (7.7 s). Not changed
  here.
- **Decision (owner):** a Mini or Midi REVEAL now prints each revealed
  square's letter in grey (0x60, as the Minute Cryptic's) once the reveal
  screen closes, and takes the owner's ink in those squares off in the
  same write (the strokes whose middle is in one). A write of the hairline
  alone then redraws the page if any stroke went. The grey triangle in
  the corner stays: it still marks the square as revealed, also after
  the grid is solved.
  - The grey letter sits 6 px inside the solved grid's black letter's
    rect and is drawn the same size, so the two are told apart by
    position (the note keeps its own copy of a picture).
  - A grey letter counts as its square's answer at CHECK; ink written
    over it isn't read. It also counts as revealed if the saved state is
    gone, as the triangle does.
  - A square already holding a letter is left as it is: a grey one isn't
    printed twice, a black one (solved) gets no grey letter. A grey
    letter erased by hand comes back at the next REVEAL.
  - When the grid is solved, revealed squares are printed grey and the
    rest black; every letter is rewritten so the print can be counted.
  - Picture names stay content-only (`xletter-<id>.png`): a name says
    neither the letter nor whether it was revealed. The log has counts.
- **Rejected:** keeping "write it in yourself" (the owner asked for the
  print); dropping the triangle (it is what CHECK reads as revealed when
  the state is gone, and the grey letter alone can be erased).

## 2026-12-09 — Build 1105 results; Daily Puzzles; the clue line; answers printed when solved

Evidence: the owner's answers to the speed checklist and
log-session-2026-12-09-200411.txt. Owner: "3. over 20 seconds for midi
from 5th december. 4. still slow around 20 seconds. 5. yes a cross is
where expected with ticks staying correct otherwise. 6. yeah switching
doesnt ruin marks (i dont think that my manual tick box indicating i have
filled in a clue should use the same tick as a correct answer) 7. yes …
9. yes amazing 10. yes … 11. short guesses can not be submitted." And:
"on a new midi no clues are shown until i click across or down and i want
final submissions on all games to turn into printed text. And i want my
games to be moved to Documents/Games/Daily Puzzles/<date>."

- **Measured:** a solved Midi CHECK took over 20 s: 11.7 s reading (20
  recognition calls), and only 3 of 40 marks already on the page were
  kept, so the write rewrote 37 (2.5 s on CHECK, 3.3 s on a tab switch).
  The page's lines came back about a pixel off what was written.
  **Decision:** a mark on the page counts as ours and kept when it is
  within 2 px of the one wanted (same kind, pen and colour; a two-point
  line either way round). A reading is kept in memory, keyed by the
  note, page and the strokes' bounds and point counts, and reused while
  that ink is unchanged; it is never saved or logged. A second CHECK
  with nothing changed should now take a second or two. The first CHECK
  of a full Midi still reads every Across answer (about 12 s).
- **Found:** a new Midi showed no clues: the device still reported the
  Mini open just after opening the Midi. **Decision:** the clues are laid
  in once the device reports the new note open (up to 2 s of reads); if
  it never does, the dialog says to tap ACROSS or DOWN.
- **Decision (owner):** new games go in
  `Document/Games/Daily Puzzles/<date>/`. Games already in
  `Document/Games/<date>/` or `Note/SupernotePuzzles/` stay where they are
  and still open from Play ("Leave them"); a day folder moved by hand into
  Daily Puzzles is found too.
- **Decision (owner: "Line through the clue … But i should be able to
  undo it"):** a Midi clue the owner ticks in its box now gets a grey line
  through its number and text, one per printed line, instead of a grey
  tick in the box. The box stays free for CHECK's tick or cross, and both
  can show. Ticking the box again, or erasing the line, unticks it. The
  line is measured with the glyphs the list is drawn with. A grey tick
  left in a box by build 1105 still counts and is redrawn as a line (one
  under CHECK's tick in a box is not: rare, and the owner doesn't expect
  to update mid-game).
- **Decision (owner: "When solved"):** once CHECK finds every square
  right (Mini, Midi) or the answer right (Minute Cryptic), the answer is
  printed and the owner's ink in the grid or boxes is taken off, in the
  same write as the marks; then a write of the hairline alone redraws the
  page. Ink elsewhere stays (the Minute Cryptic reaches less far above
  the boxes, so an underlined definition stays).
  - Crosswords: a black capital per square, below its clue number and
    clear of the reveal triangle, white (see-through) around it.
  - Minute Cryptic: the owner's letters in black, 6 px inside their boxes
    and the same size as a revealed letter; revealed letters stay grey on
    their boxes. CHECK and REVEAL tell the two apart by position.
  - A printed square or box counts as its answer and isn't read again:
    a later CHECK reads and asks nothing, even with the saved game gone
    or ink written over it. REVEAL on a printed Minute Cryptic says it's
    solved. A print that only partly landed is done again without
    doubling letters.
  - If the letters can't be made or the note changed, nothing is printed,
    the ink stays, the usual marks still go on, and the dialog says so.
  - Pictures are named by content only (`xletter-`, `mcletter-`); logs
    give counts (`printed`), never letters.
- **To measure:** the solving CHECK's time on a Midi (the write reads the
  grid's strokes in full to take them off); that the screen shows the
  letters and no ink; a second CHECK's time.
- **Still open:** what the owner meant by "Added ultra code".

## 2026-12-09 — Wordle: a checked guess is printed; titles and updates

Owner: "i want worlde submissions to change to inserted text (the same way
minute crypted revealed characters do) this way i cant change previous
guesses once submitted." And: "Don't move titles, and don't worry about
keeping progress across updates. I don't expect an update to be
downloaded mid game".

- **Decision (owner):** the titles stay where they are, and progress isn't
  kept across updates (an update still empties the plugin's folder).
- **Decision:** CHECK prints each scored guess in its squares, one picture
  per square: a black capital (the Minute Cryptic's semi-bold set, half
  the square high) on the square's grey, dark for the right place, light
  for elsewhere, white (see-through) when the letter isn't in the word.
  The pictures replace the grey tiles. Each is kept as
  `wtile-<content id>.png`; the name never says the letter or the shade.
- **Decision:** the owner's ink in a row printed now goes in the same
  write as the letters: every stroke that starts in the grid near that
  row and whose centre is in the row's band (its squares and half the gap
  on each side). Ink in rows that aren't scored (not five letters, or
  after the solving row) stays. The write removes strokes, which redraws
  only their patch, so a write of the hairline alone after it redraws the
  page, as on the Minute Cryptic's REVEAL.
- **Decision:** a printed row is one with our pictures on all five squares
  and the word the owner confirmed for it in the saved game. It isn't read
  again (faster: only new rows are read) and counts as that word, so ink
  written over it later changes nothing. Our pictures on all five squares
  without a saved word (the saved game was lost) are left as they are,
  the row isn't counted, and the dialog says so.
- **Decision:** the saved game is needed now. If it can't be read, CHECK
  reads and prints nothing and says so. It is saved before the page
  changes; if that fails, nothing is printed (the ink stays) and the
  dialog says so. Otherwise a row could lose its ink without its word
  being kept.
- **Decision:** every CHECK writes all the letters and keys again, as the
  tiles were (pictures can't be matched on the page). A new letter
  picture takes about 0.1 s to draw on the Manta (sampling worked out per
  row and column: 3 times faster, same pixels; the Minute Cryptic's
  letters gain too); one drawn before in the session is reused.
- **Not handled:** a Wordle started before this build: its rows shaded on
  all five squares would count as printed with their ink left on top. The
  owner doesn't expect to update mid-game.
- **To measure:** the letters show and the ink is gone after CHECK, and
  the page is redrawn; a second guess reads one row only (`printed rows:
  not read`); CHECK's time.

## 2026-12-08 — Speed pass

Owner: "you can move onto speed optimisations." Evidence: the owner's logs
of builds 1080–1099. Timings below without a build were measured here
with Node's JIT off, which gave the same draw-to-encode ratio (1:3) as
the Manta (about 13 times faster than the Manta).

- **Measured:** a new page took about 1 s to draw the first time in a
  session (0.15 s after) and 2.9 s to encode. A solved 7×7 CHECK took
  11 s: 4.3 s reading the Across entries, 5.6 s the Down entries, 2.0 s
  writing marks. A marks write costs about 60 ms per mark added (85
  removed and 84 added: 5.3 s). A Midi tab switch took 2.5 s, 1.35 s of
  it rewriting 19 marks.
- **Decision:** the PNG encoder writes straight into one growing buffer,
  each match as one precomputed write, and counts zeros four pixels at a
  time where a row matches the one above. The canvas marks the rows each
  drawing call may change and the encoder skips comparing the others
  (about 80% of a page). The bytes are the same as before (tested on all
  four game pages and on random shapes). Encode 275 → 52 ms here.
- **Decision:** a glyph decodes only its own bytes, not its whole font
  set. First draw 55 → 22 ms here.
- **Decision:** CHECK reads the Across entries first, then a Down entry
  only if one of its squares isn't already the answer read Across. An
  Across letter that is the answer decides the square whatever else is
  read (judgeCell; a test checks every combination), so no verdict
  changes. A solved grid is read Across only. The confirm dialog's "Read
  two ways" lines can only come from Down entries that were read.
- **Decision:** CHECK and REVEAL on the Mini and Midi, and Midi tab
  switches, leave our line marks already on the page as wanted and write
  only the others. Marks match by kind, pen, colour and points; widths
  when both sides give one. Pictures never match (the note reports them
  under other paths), so the Midi's list is always rewritten. A write
  that would only remove rewrites one kept mark (a batch can't be a pure
  delete). Rejected for the Minute Cryptic and Wordle: their marks are
  pictures, and the Minute Cryptic rewrites them on purpose to redraw the
  screen after a dialog. The Midi's redraw after a pen dot lands during a
  switch also rewrites everything.
- **Decision:** the 2 s debounce holds back only a second tap on the
  button that fired (build 1089 dropped a hint tap 2.0 s after another
  hint button). The tabs still aren't debounced.
- **Not changed:** the Mini, Midi and Wordle titles. The Mini's title has
  50 px to its byline and 100 px to the grid, so moving it means moving
  the grid, and old pages would then read wrong without a new page
  version. Asked the owner. **Owner (2026-12-09):** don't move them.
- **To measure:** `encodeMs` and `drawMs` on a new page; CHECK's time on a
  solved grid and on a second CHECK ("marks: unchanged"); a tab switch;
  that the screen shows every change.

## 2026-12-08 — D.1 results (build 1099)

Evidence: the owner's log-latest.txt and four screenshots: "new games can
not be created from a document, but once they exist they can be accessed
from a document."

- **Measured:** from the document reader, `createNote` answered 102 for
  `Document/Games/<date>/` and again for the old folder; the dialog said
  to open a note first. From a note, `Mini.note` was made in
  `Document/Games/2026-12-08/` (76 ms). A game note that exists opens
  from a PDF. The menu shows Play and Setup only.
- **Found:** a Minute Cryptic REVEAL after the update printed the first
  letter again and took the earlier revealed I off the page. The update
  had emptied the plugin's folder, so the saved list of revealed letters
  was gone, and REVEAL's write replaces every letter picture.
  **Decision:** REVEAL reads the page first: a letter printed on a box
  counts as revealed, the saved list is repaired, and every printed
  letter is written back with the new one. If the page can't be read,
  nothing is revealed. The log adds `onlyOnPage` (a count).
- **Found:** both uploaded logs were cut at an old size: `log.txt` ended
  at build 1092 and `log-latest.txt` mid-line. **Decision:** Write log
  now saves `log-session-<date>-<time>.txt`, a new name each time,
  deletes earlier copies (and `log-latest.txt`), and shows the line count
  and the time on the last line, so a copy can be checked.
- **Owner:** Wordle guesses, once checked, should turn into printed
  letters, like the Minute Cryptic's revealed ones, so they can't be
  changed. Built 2026-12-09 (entry above).
- **Closed:** the hints used on a Minute Cryptic and a Mini's CHECK count
  live only in the plugin's folder and are lost at each update. Owner
  (2026-12-09): "don't worry about keeping progress across updates. I
  don't expect an update to be downloaded mid game".

## 2026-12-08 — D.1: games in Documents, Puzzles in documents, a short menu

Owner: "save games under documents (do a general testing artifact
cleanup). i also want to access the puzzle plugin from any document, not
just on open notes since it doesnt turn that current note into a game."
Owner's answers: one folder per day; trim the Puzzles menu only (no
files deleted on the device, old notes not moved); this first, the speed
pass after.

- **Decision:** new games are made in `Document/Games/<date>/`, one note
  per game: `Mini.note`, `Midi.note`, `Wordle.note`, `Minute
  Cryptic.note`. The date is the puzzle's (the feed's date for a
  crossword shown before release, the local date for Wordle and the
  Minute Cryptic). Rejected: `Document/Games/NYT/<date>/` (DESIGN §6a's
  first idea): the Minute Cryptic isn't the NYT's, and one folder per
  day keeps a day's games together.
- **Decision:** notes made before in `Note/SupernotePuzzles/` stay there
  and are still found, reopened and played: Play opens the day's note if
  either exists, the day folder first. Rejected: moving them (the owner
  said not to).
- **Decision:** if the note can't be made in `Document/`, for any
  reason, it is made in the old folder instead and the log says why, so
  a refusal of `Document/` can't stop play. If that answers 102 too (notes
  are made only while a note is open), the dialog says to open any note
  first. To measure on the device: whether `createNote` works in
  `Document/`, whether the note app opens a note kept there, and what
  `createNote` answers from the document reader.
- **Decision:** the Puzzles button is registered for `NOTE` and `DOC`
  (the document reader), so a game can be started while reading. Play
  never changes the open file: it makes or opens the game's own note.
  The press log keeps only the button id and the open file's extension
  ("pdf"), never a document's name. Page buttons act only on game notes;
  taps on other notes and documents are never logged.
- **Decision:** the menu has Play (the four games and CHECK this puzzle)
  and Setup (import or forget the NYT token), with Show log and Write log
  now. Removed, with their tests: the P1–P11 test screens, Environment
  info, Create probe note, Start sample Mini, and code only they reached
  (probe pages and their READ/TAP buttons, tap logging, the tile test,
  feed shape logging, P1 scoring). The sample Mini stays as test data.
- **Result:** the embedded template module drops from 635 KB to 4 KB
  (only the Wordle tiles are shipped; game pages are drawn on the
  device). The sample Mini is still rendered at development time, into a
  test-only file, so the device renderer is still compared with resvg.

## 2026-12-08 — M-C.2 results (build 1092)

Evidence: the owner's log and a screenshot of the solved page ("i am
happy").

- **Measured:** the feed's reveal order counts from 0 (`orderFrom` 0).
- **Measured:** two REVEALs, each after a letter was written in the box:
  the owner's stroke (1 each time) went out in the same write as the
  letters, every letter was found again ("2 of 2", "3 of 3"), and the
  page was redrawn after. About 1.1 s from "Reveal" to done; the redraw
  before the question about 0.6 s. Close changed nothing.
- **Measured:** CHECK took the 2 revealed letters as written (6 boxes
  inked, 8 letters known), judged it right and kept the letter pictures.
  The grey S sits beside the owner's letters, clearly printed.
- **Seen:** the first REVEAL after installing found the kept puzzle gone
  (an update empties the plugin's folder) and the network down; the next
  tap, with Wi-Fi, fetched it again. As designed.
- **Owner:** the screenshot (one grey letter, the S) was taken before the
  second REVEAL; the tick came from an earlier CHECK.

## 2026-12-08 — Minute Cryptic REVEAL, letter by letter (M-C.2)

Owner: "add letter by letter reveal functionality".

- **Decision:** REVEAL asks first ("Reveal a letter? It counts toward
  par.", with hints used and letters revealed so far), as the next hint
  does: a stray tap would cost par. On "Reveal" the next letter in the
  feed's `letterRevealOrder` is printed in its box.
- **Decision:** the letter is printed in the box, a grey capital (0x60)
  about half the box high, as the website fills the letter in. The plan
  said a dialog and the Mini's grey triangle; a letter in the box is what
  the owner would write there, and CHECK can take it as written. It is a
  picture (the eraser reached lines, build 1086), drawn on the device
  from a new glyph set (semi-bold, 128 px, A–Z only; the atlas grew
  127 KB), kept as `mcletter-<content id>.png` in
  MyStyle/SupernotePuzzles: the name never says which letter. Found again
  by position, exactly on a box.
- **Decision:** each REVEAL writes every revealed letter again with the
  new one, so one deleted from the page comes back. The page is redrawn
  before the question (build 1086's vanishing letters).
- **Decision:** CHECK takes a revealed letter as written; ink in that box
  (e.g. traced over it) is left out. Revealed means the state says so or
  a letter picture sits on the box, so a save that failed, or a state
  that can't be read, doesn't make a printed letter read as empty. A
  failed save after printing is said in the dialog.
- **Decision (owner):** REVEAL takes the owner's ink out of the box it
  fills ("reveal should remove ink under that grey letter"): the strokes
  that start in that box, of any length, seen just before the write, go
  in the same write as the letter (nothing is lost if the write fails).
  That write removes strokes, which redraws only their patch, so a write
  of our hairline after it redraws the page (about 0.2 s more). Ink
  written over a revealed letter later stays, and CHECK leaves it out;
  the log counts the strokes taken out, nothing more.
- **Decision:** the reveal order is taken counted from 0 or from 1 (each
  must be every position once; which one isn't measured: the log says
  `orderFrom` 0, 1 or none); otherwise left to right.
- **Decision:** REVEAL runs like CHECK and the hints: one run at a time
  (a tap during it is turned away), its dialog not logged, and the 2 s
  debounce starts again when it ends. Logs hold counts only: never the
  letter, the box or the picture's name.

## 2026-12-08 — M-C.1.3 results (build 1089)

Evidence: the owner's log and a photo of today's page; "everything seems
good".

- **Measured:** the hint buttons printed with today's types (INDICATORS,
  FODDER, DEFINITION; the longest at 38 px fit). Each tap showed its own
  hint; a hint seen again wasn't counted (hints used 1, 2, 3 over 7 taps).
  Every range's end (6 of 6) again fell at a word's end read as [start,
  end).
- **Measured:** CHECK with a box empty or unread (twice), and every hint,
  redrew the page first (two writes, about 0.4 s); no letters vanished
  (owner).
- **Measured:** the cross and then the tick went in as a picture and were
  found again by position ("2 of 2 found after"); the tick replaced the
  cross.
- **Seen:** one hint tap 2.0 s after the previous one was dropped by the
  2 s debounce (meant for a double tap on the same button); the next tap
  worked.

## 2026-12-08 — The crosswords before today's is out

- **Owner (east of New York):** "in the morning … only Wordle and minute
  cryptic get fetched. The crosswords are still set to yesterdays, later
  today I will be able to access the crosswords too."
- **Measured (2026-12-08 00:28 UTC):** the Mini's and the
  Midi's "current" feeds were 7 December's; 8 and 9 December by date
  answered 404. So today's can't be fetched early: it isn't out.
- **The NYT's hours** (as reported by Beebom and Bored Panda): Monday to
  Saturday's crossword at 10 p.m. New York time the evening before,
  Sunday's at 6 p.m. on Saturday. In UTC+8, for example: 11:00, Sunday's at 07:00 (an
  hour earlier in New York's summer time). The Midi is taken to keep the
  same hours (not confirmed).
- **Before:** Today's Mini and Midi opened the NYT's current puzzle, the day
  before's in the owner's morning, without a word.
- **Decision:** when the NYT's newest is from before the device's date,
  Today's Mini (Midi) says when today's comes out, by the device's clock,
  and asks "Open Monday's Mini instead?" (Open Monday's / Not now). Not now
  makes no note and says to try again then. Open says on the page dialog
  which day it is. A feed for today or later (west of New York) is opened
  as before. The log has the wait in minutes, never the local clock time
  (it says roughly where the owner is).
- Wordle and Minute Cryptic go by the device's date already: unchanged.
- **Later:** the morning download can wait for the release time.

## 2026-12-07 — Minute Cryptic: choose the hint (page version 4)

- **Owner:** "with the hints i should be able to chose which hint i get
  shown like the actual website so chose indicator, definition, fodder".
- **Decision: page version 4.** HINT gives way to one button per hint,
  between REVEAL and CHECK, named by the hint's type as the feed gives it,
  in capitals ("DEFINITION", "INDICATOR", "FODDER"), in the feed's order.
  - Three spots, 290 px wide, about 42 px apart; one hint takes the
    middle, two the outer spots. No or more than three hints: HINT as
    before. A hint without a type is "HINT n"; a repeated type is numbered.
  - Labels share one size, the largest that fits them all (38 px for those
    three; measured widths in the tests).
  - The middle spot lies inside HINT's, so on an older page a tap there is
    still HINT; the outer spots do nothing there.
- **Decision:** a tap shows that hint straight away ("Definition hint", the
  clue with its parts in bold, the hint, hints used against par), as on
  the website. The first time counts toward par; again, it doesn't. No
  question first: one tap, one hint. Logs: which hint (its number), never
  its type or text.
- After a wrong answer, CHECK names the hints not seen yet ("Tap
  DEFINITION or FODDER for a hint.").
- **Rejected:** a choice in the firmware dialog (two buttons at most), and a
  screen of its own (a tap away from the page; the owner chose the dialog
  for hints).
- Notes made before keep their page and HINT. To try the buttons, today's
  note is made again (its hints used start again) or tomorrow's.

## 2026-12-07 — Minute Cryptic, take 3: redraw after a dialog; the mark as a picture

Evidence: the owner's log (build 1086) and a screenshot ("pressing check
wiped out previous text when i didnt have all the boxes filled, but then it
all appeared again later", "the tick/cross can be partially erased using
the pens eraser").

- **Measured:** the tick and cross changed on screen at once (4 CHECKs,
  wrong and right in turn, pen and finger). Take 2 works.
- **Measured:** the first CHECK, by pen with 5 of 6 boxes written, wrote
  nothing and showed what it read. The owner's letters then went from the
  screen. The next CHECK, 12 s later, read every stroke (14), wrote its
  mark, and the letters were back.
- **Inference:** the letters were in the note all along; the screen showed
  the page without them until a write redrew it. Every dialog that wrote
  nothing could do the same: CHECK with a box empty or nothing written,
  CHECK stopped at "Is this what you wrote?", HINT and REVEAL.
- **Decision:** before such a dialog, Minute Cryptic redraws the page: two
  writes of our hairline. The first takes off the tap dots with it; the
  second removes no stroke, which is the kind that redraws the page. About
  0.3–0.5 s. The tap dot of a CHECK that judged nothing now goes too.
- **Decision:** the tick and cross are now a picture (drawn on the device
  with a round 10 px pen, kept in MyStyle/SupernotePuzzles as
  `mcmark-<content id>.png`), placed on the verdict spot. The eraser
  erased the lines; a placed picture it shouldn't (Wordle's tiles are
  pictures; to be seen on the device). Our picture is found by where it
  sits, as Wordle's. Marks drawn as lines on pages checked before are
  removed as before. If the picture can't be made, lines as before.
- **Rejected:** redrawing after the dialog closes (a hook from the tap
  handler back to the game): writes before the result dialog are what
  left the letters showing in take 2, so the same order is used.
- **Not changed:** the Mini, Midi and Wordle. No one has seen their ink
  vanish; if it does, the same redraw fits them.

## 2026-12-07 — Minute Cryptic, take 2: the mark redraws; the page re-laid

Evidence: the owner's log (build 1085) and a screenshot ("the tick or
cross does not change after a new submission", "the wheel a little
bigger", the title "not covered by the toolbar", the notes "just above the
reveal hint check boxes", the boxes "closest to the question").

- **Measured:** every CHECK that changed the verdict did so in the note
  (old marks and a pen tap's dot removed, the new mark added and found
  again), but the screen kept the old mark, even after the result dialog
  closed. Builds 1084 (cross to tick) and 1085 (tick to cross). The
  screenshot, taken later, shows the right mark.
- **Inference:** as with the Midi tabs: a write that removes a pen tap's
  dot redraws only the dot's patch on screen.
- **Decision:** CHECK takes the tap dots off first, in a write of their own
  (with our hairline: a batch can't be empty). Then the verdict's write
  removes no stroke, which redraws the page (Midi tabs since take 6).
- **Decision (owner): page version 3.**
  - The title 50 px lower (the toolbar covers the top ~115 px).
  - The boxes 60 px under the clue's last line, and the verdict spot 50 px
    under the boxes.
  - The notes just above the buttons.
  - The wheel in the middle of the space left, bigger: radius 200 + 7 per
    letter, at most 330 (242 at 6 letters; it was 186).
  - Pages made with versions 1 and 2 are read with their own box
    positions, found by the template's version.
- **Measured:** letters written around the wheel (18 strokes on the page)
  didn't change what CHECK read.
- **Not changed:** the Mini, Midi and Wordle titles are also at 150 and may
  sit under the toolbar too; their CHECKs still remove dots in the same
  write as the marks (their dialog redrew them in take 3).

## 2026-12-07 — M-C.1 results (build 1084); an anagram wheel

Evidence: the owner's log and six screenshots of today's puzzle.

- **Measured:** Today's Minute Cryptic fetched, drew (0.8 s) and encoded
  (2.6 s; speed work later) the page, made the note and opened it.
- **Measured:** HINT 1, 2 and 3: every range's end (5 of 5) fell at a
  word's end read as "the character after", none read as "the last
  character"; the bold parts in the screenshots are whole words.
  **Decision:** ranges are [start, end), the code's default; the counts
  stay in the log in case a puzzle disagrees.
- **Measured:** CHECK on a page with no answer asked for one; with a box
  empty it showed what it read; full, it asked, then drew a cross; after a
  fix, a tick that replaced the cross. Tap dots on the buttons were tidied.
- **Seen:** a pen tap on a dialog's button also leaves a dot on the page
  under it (the dots by the instructions). They aren't tidied: they're
  outside the buttons and could be the owner's own ink. A finger on the
  dialog's buttons leaves none.
- **Decision (owner):** an anagram wheel, "template dots (the same number
  as the answer's length) in the shape of a circle". Grey dots (18 px)
  around a circle below the instructions, the first at the top, then
  clockwise; the circle grows with the letters (radius 150 + 6 per letter,
  at most 270: 85 px or more between dots). Printed only: CHECK reads the
  boxes, so letters written at the wheel are left out. Page layout version
  2 (the boxes haven't moved); a note made before keeps its page.

## 2026-12-07 — M-C.1: the Minute Cryptic page, HINT and CHECK

- **Decision:** one page drawn on the device, like Wordle: the clue large
  (48 px regular, added to the glyph atlas), one box per letter with gaps
  between words from `config`, the verdict spot under the boxes. The
  boxes depend only on the word lengths, so CHECK finds them again from
  the kept puzzle.
- **Decision:** HINT is a third printed button between REVEAL and CHECK.
  It overlaps where a Midi's ACROSS/DOWN tabs are; a tap there is HINT
  only on a Minute Cryptic note and a tab only on a Midi.
- **Decision:** a hint is shown once without asking; the next one only
  after "Next hint" in a question that shows the last one again, so a
  stray tap never uses up a hint. Hints are kept in the state as
  `hint1`…; letters revealed (M-C.2) will join them for par.
- **Decision:** CHECK judges only a full answer, after "Is this what you
  wrote?" (as Wordle and the Mini). Its mark is a tick or a cross under
  the boxes, our straight lines found by position as in the Mini.
- **Kept to the rules:** the log has no clue, hint, answer, setter, what
  was read, time zone or web address; HINT and CHECK dialogs aren't
  logged. The hint's range ends are logged as yes/no counts only.

## 2026-12-07 — M-C.0 results: send the clock's offset; hints in bold

Evidence: the owner's log (build 1080, 4 runs of P11) and a screenshot of
the hint styles ("from the prompts i like 5 the most").

- **Measured:** the Manta names a time zone, and it agrees with the clock.
  Today's puzzle with that zone and with the clock's offset as
  `Etc/GMT±N`: HTTP 200, the same puzzle. With no zone: HTTP 400. The
  puzzle's date was the device's date. Content type `text/plain`; about
  2 KB.
- **Decision:** the game sends the clock's offset (`Etc/GMT±N`), not the
  zone's name: it gives the same "today" and says less about where the
  owner is. The name is sent only when the offset isn't whole hours (no
  `Etc` zone exists for it).
- **Measured (shape only):** `puzzleId` (a 36-character id), `clue` (parts
  `{text, type}`; type null), `answer`, `config` (the word lengths),
  `puzzlePieces` (one per letter, keyed: `answer`, `isRevealed`, `input`),
  `letterRevealOrder`, `hints` (3: `text`, `type`, `colour`,
  `highlighting` [[start, end], …]), `hint` (null), `par`, `parDetails`
  (average par, solve counts), `setterName`, `date`, `hasBonus`, and video
  links (not used).
- **Measured:** the clue's parts joined with single spaces are 70
  characters; the highlight ranges run 0–69. So the ranges count
  characters of the clue joined with spaces. Whether an end is inclusive
  is checked in M-C.1 (on the device, as yes/no counts).
- **Decision (owner):** a hint's highlighted part is shown in **bold**
  (Unicode sans-serif bold letters, style 5): the Manta's dialog shows
  them. The combining underline (4) came out uneven. Only letters and
  digits turn bold; punctuation stays as it is.
- **Fixed:** a probe's result showed at the bottom of the menu, below every
  button, so it looked as if nothing happened. It is now above the buttons.

## 2026-12-07 — NYT account sync: what a logged-out web session shows

Evidence: the owner's Burp history of the web Wordle and Mini, logged out
("so later i can play on my supernote while actually submitting results so
my friends can see how i did"). Read for addresses, header names, field
names and shapes only; nothing from it is in the repo.

- **Measured:** logged out, the games submit nothing; progress stays in the
  browser. No login cookie was in the capture.
- **Measured (from the game code):** logged in, results are saved with
  `POST https://www.nytimes.com/svc/games/state` and read back with
  `GET /svc/games/state/<game>/latests?puzzle_ids=…` (403 logged out).
  Crossword game names: `crossword_mini`, `crossword_midi`, and others.
  Today's puzzle numbers come from `/svc/crosswords/v3/games-hub-puzzles.json`
  without a login.
- **Not known:** the save's body (built by scripts the browser had cached),
  and what friends' views read.
- **Decision:** account sync comes after Minute Cryptic; plan in
  `docs/history/NYT-SYNC-PLAN.md`. It needs the owner to change the cookie rule
  first (the NYT-S cookie is never sent today), and a safe way to send it.

## 2026-12-07 — M-C.0: the Minute Cryptic probe (P11)

The owner's go-ahead: "finish midi off before moving onto minutecryptic"
(the Midi's PR is open).

- **Decision:** P11 asks for today's puzzle with the device's zone name,
  with the clock's offset as `Etc/GMT±N`, and with no zone, so we learn
  whether the game needs the name at all. It sends no cookies and no NYT
  headers, and keeps nothing.
- **Decision (privacy):** the zone's name and the URL that carries it are
  never logged. The log says only whether the device names a zone and
  whether it agrees with the clock. `fetchUrl` logs a label, never a URL.
- **Decision:** the hint prompt's look is chosen on the device: an invented
  clue marked 7 ways in the firmware dialog, because its font decides
  what shows (combining underline and Unicode bold may not).
- **Rejected:** a guessed zone such as `UTC` when the device names none: it
  could give yesterday's or tomorrow's puzzle near midnight.

## 2026-12-07 — Midi close-out review: ticks kept only when their ink goes

The final review of the `midi` branch, before its PR.

- **Fixed:** a write that takes in the owner's tick strokes now leaves the
  page alone if any stroke the read saw isn't there at the write (the page
  changed, or a tick was erased in between). Before, the ink that was left
  was still remembered as a tick, so the next switch read it again and
  unticked the clue. A switch then reads the page again; CHECK says the
  marks weren't updated.
- **Faster:** a tab tap that waited behind another switch reads once for
  its dot instead of for up to 1.5 s. The switch before it has usually
  removed that dot already (build 1074: 3 taps lost about 1.2 s each). If
  the dot lands during the write, the after-write check still draws again.
- **Tidied:** one `isMidiNotePath` for the menu and the tab taps.
- **Left for the device:** a note just made is still read once by the list
  write. Build 1073 suggests that first read can show the old note; 1074
  laid Across in every time.

### Result (build 1076, the owner's log)

- **Measured:** 19 pen taps on the tabs; 19 switches, all done. 9 taps
  waited behind a switch. 7 of those saw their dot on the one read; 2 didn't
  (it was already gone) and lost about 0.1 s instead of 1.2 s.
- **Measured:** the owner's ticks were taken in 4 times (6 tick strokes).
  The ticked count went 2, 4, 6, 7, 8 and never dropped. The new guard
  (tick strokes not found at the write) never fired.
- **Measured (speed, for later):** the list write grows with the ticks on
  show: 0.5 s with 5 marks, 1.3–1.6 s with 19 (2 grey lines and a hairline
  per tick). A pen switch took 1.5 s with 2 ticks, 2.5 s with 8, and 3–4 s
  when it also took in ink. The first Down after a restart spent 2.6 s
  drawing the Down pictures (kept after that).
- **Seen:** a 159×56 px stroke on one of the buttons, left alone (it isn't
  tap-sized); every scan reads it.
- **Not known from the log:** what the screen showed.

## 2026-12-07 — Midi tabs, take 6: the dot goes first again; no timers

Evidence: the owner's log (build 1073) and a screenshot ("no clues are
showing for a long time at the start, and the clue swaps work much worse - i
now need to refresh the page for it to act").

- **Measured:** with the dot left on the tab, no pen switch showed on screen.
  The log has 12 pen switches written and verified. The screenshot shows an
  empty clue panel and both tabs white, with three dots. Build 1069 (list
  first, dot second) failed the same way. Only "dot first, then the list"
  (1070, 1072) has redrawn after a pen tap. Finger taps redraw either way.
- **Measured:** the first pen tap waited 75 s. Its dot wasn't there at the
  first read, and the 150 ms wait used a JS timer. The timer ran only when
  the owner opened Puzzles, 145 ms after the button press. **A JS timer
  doesn't run while the plugin's view is closed.**
- **Measured:** on the Midi note just made again, the first read found 8
  tick strokes in the clue panel. The write's own read a moment later found
  none, so the switch stopped and no list was laid in. **Inference:** the
  first read showed the old note at the same path.
- **Decision:**
  - A pen tap's dot goes first, in a small write of its own (the dots and our
    hairline only), then the list. When there are ticks to take in, the dots
    go with them, as in 1072.
  - The wait for the dot is back-to-back reads (up to 15, at most 1.5 s), no
    timer. If the dot lands during the switch anyway, the dot goes and the
    list is written again.
  - A note just made lays Across in without reading the owner's ticks.
  - If the tick strokes a read saw are gone when the write looks again, the
    page is read again once.
  - Every tab tap that waited runs, even on the tab that just ran: its switch
    removes its dot, so no dot waits long. Dots of taps that never ran are
    removed by the next switch.
- **Open:** a removed dot can still leave a grey square that stays (1072).
  The owner's test of what clears it is still to come.
- **Result (build 1074, owner: "looks good"):**
  - Reopening the note removed the 18 dots 1073 had left, in one small write.
    Then it laid in Across.
  - 20 pen and 3 finger taps; all 24 switches were done, none ignored.
    11 taps came during a switch, waited, and ran.
  - The dot write takes 0.12–0.18 s and the list write 0.34–0.52 s. A pen
    switch takes about 1 s from tap to done when the dot is there at once.
  - Three taps that waited never saw their dot (15 reads, 1.1–1.2 s lost):
    the switch before them had already removed it. A speed item for later.
  - Two tick strokes were taken in on a finger switch, and the ticks followed
    their list.

## 2026-12-07 — Midi tabs, take 5: switches leave the pen's dots; quick taps wait

Evidence: the owner's log (build 1072) and a screenshot ("clicks that
shortly follow each other cause problems").

- **Measured:** the screenshot (Down on show) has four grey squares on the
  white ACROSS tab, about 48 px each. Each sits where a pen tap touched
  ACROSS while Across was on show, and the plugin later removed that tap's
  dot. Two squares still show the dot. They stayed through every later
  switch, finger switches too.
- **Measured:** four tab taps were dropped: one during Today's Midi, and three
  within 2 s of a switch. The log shows more dots removed than taps logged,
  so some taps during a running switch were dropped without a log line. A
  dropped pen tap leaves its dot, and the next switch removed it.
- **Inference:** removing a pen stroke can leave its patch on screen as it
  looked at some moment, and later redraws don't clear it. The screenshot
  ticks Down 2, 17 and 22, but the last write drew one grey tick in the Down
  list. The other two may be the same kind of stuck patch, left where tick
  strokes were removed.
- **Decision:**
  - A list switch no longer removes pen-tap dots from the buttons. CHECK and
    REVEAL tidy them, as before; their dialog or the Puzzles view redraws the
    page afterwards. Only the owner's tick strokes are removed during a
    switch, in a write of their own as before. This takes back take 3's
    choice: small black dots now gather on the tabs until CHECK, which
    beats grey squares that stay.
  - The tabs aren't debounced. A tab tap that comes while another tap runs
    waits for it, then runs; only the latest waits. A tap on the tab whose
    switch just ran is let go: its list is on show.
  - If the pen's dot wasn't seen before the write but has landed by the end,
    the list is written once more: that write removes no stroke, so it
    redraws the page.
- **Rejected for now:** forcing a full redraw after each switch. Nothing has
  been tested yet that clears the squares. `reloadFile` drops unsaved ink, a
  dialog needs a tap, and opening the Puzzles view flashes the screen. The
  owner is asked what clears them on the device.

## 2026-12-07 — Midi tabs, take 4: a pen tap waits for its own dot

Evidence: the owner's log (build 1070) and photos.

- **Measured:** the ticks follow their lists, as asked. Finger switches all
  worked; pen switches nearly all. Two pen taps left a small grey square and
  the old list. Pressing again worked.
  - The first was the first pen tap: the page read found no tap dot, and
    the next tap found two.
  - The second fits the same story, as far as the log can tell: the dot
    found then was an earlier, unlogged tap's (taps during a switch are
    dropped without a log line), and the next tap found two.
  - So: when the tap's own dot lands in the note during the switch, the
    screen redraws only the dot's patch.
- **Owner:** all else satisfactory. The eraser can erase the plugin's grey
  ticks: before one switch, two of the plugin's lines (one grey tick) were
  gone from the page.
- **Decision:** after a pen tap on a tab, the switch first waits for that
  tap's dot: a stroke among the six newest that starts within 24 px of where
  the pen touched. It reads up to 10 times, 150 ms apart; then the two writes
  run as before. If the dot never shows, the switch goes ahead, and the log
  says so. A finger tap waits for nothing.
- **Rejected:** a second redraw after every switch: it costs every tap
  (finger too) about half a second, and wouldn't help when the dot lands
  even later.

## 2026-12-07 — Midi: the owner's ticks follow the list

- **Owner:** wants to tick off the clues they've tried, with the pen. With one
  list at a time, ink ticks stay where they were written when the list
  changes (a placed picture can't cover ink), so they end up on the other
  list.
- **Decision (owner's choice, of three):** ticks follow the list.
  - When the list is switched (or CHECK runs), a small stroke in a box of
    the list on show is a tick: no larger than 120 px either way, centred
    within 28 px of the box, started in the clue panel. It goes to the
    nearest box.
  - The plugin removes those strokes and remembers the ticks. It draws a
    grey tick in each ticked box whenever that list is on show. CHECK's
    black tick or cross wins in a box it judged.
  - Ticking a grey tick again unticks it. So does erasing it (the eraser
    can; build 1070).
  - Only the strokes the first read saw are removed; one written since is
    left alone. Other writing in the panel is never touched.
- **Remembered on the page:** one white hairline per ticked clue in the right
  margin (x 1856–1916; Across and Down in their own columns, placed by clue
  number). Installing a build empties the plugin's folder, and the page
  keeps them. Nothing is printed right of x = 1820 (tested on the widest
  Midi).
- **Order of writes (changes take 3):** first the tick strokes and any tap
  dot go, with the list on show left as it is (its ticks now grey). Then the
  other list goes in, in a write that removes no stroke, which is the kind
  that redraws the page. If the first write fails, the switch stops, so ink
  ticks never end up over the other list. If the second fails, the page
  still shows a whole list.
- **Rejected:** a tap on a clue to tick it (no ink touched, but each tap
  takes 1–2 s and quick taps are slowed); printing both lists again (smaller
  squares, a busier page).

## 2026-12-05 — Midi tabs, take 3: the pen's dot goes in a write of its own

Evidence: the owner's log (build 1068), three photos, and the build 1066 log
read again.

- **Measured:** finger taps on ACROSS / DOWN switch the list (no overlap,
  the chosen tab dark grey). Pen taps run the same switch (logged as done,
  and all the pictures were found again by position) but the screen keeps the
  old list. All that changes is a small grey square where the pen touched:
  the new tab's grey, seen through the redrawn patch. Every pen switch
  removed the tap's dot in the same write as the pictures. No finger switch
  had a dot, and every finger switch redrew the page. CHECK and REVEAL by pen
  are redrawn when their dialog closes.
- **Decision:** a tab switch writes the list, the tab and the marks with no
  stroke removed. Then, in a second write, it removes any tap dot on a button
  and replaces the hairline (a batch can't be empty). A finger tap has no dot,
  so it gets one write.
- **If the pen still doesn't redraw:** the cause is the pen itself (e.g. the
  note not redrawing while the pen is near), not the dot. Finger taps work
  meanwhile.
- **Rejected:** `reloadFile` to force a redraw: it drops ink that hasn't
  been saved. Leaving the dots until the next CHECK: black dots pile up on
  the tabs.

## 2026-12-05 — Midi tabs, take 2: a placed picture's white is see-through

Evidence: the owner's log (build 1066) and photo after tapping DOWN.

- **Measured:** the switch itself worked (0.5–0.6 s per tab tap, pictures
  found again by position), but the Down list showed through the printed
  Across one, and both tabs went black. A placed picture's pure white is
  see-through on the Manta; its other pixels cover the page (this also
  explains the M3.2 photo: the faded Wordle keys' grey letters sat over the
  printed black ones). **Decision:** new Midi pages (layout version 3,
  `midi-L3c…`) print the clue panel empty; the list on show is laid into it
  as a picture (Across when the note opens; the ACROSS tab lays it in if
  the note wasn't ready), and the chosen tab gets a dark grey picture (no
  white in it). Version 2 pages (one build) can't switch: a tab tap or a
  CHECK clears their Down pictures, and the dialog says to make the Midi
  again.
- **Recognition at 153 px squares:** a full 10×9 Midi read with one square
  unread and nothing misread; solved on the second CHECK.

## 2026-12-05 — Not planned: Spelling Bee, Strands, Letter Boxed

- **Decision (owner):** no Spelling Bee, no Strands and no Letter Boxed;
  the owner plays them on the phone.

## 2026-12-05 — Midi device results; one list at a time (layout 2)

Evidence: the owner's log (build 1065) and a photo of the Midi page.

- **Result:** Today's Midi fetched (252 ms), drew its 10×9 page (1.0 s +
  4.4 s encode), and solved after the owner fixed misreads at the prompt.
  A CHECK reads 35 entries in about 22 s. The Mini still works and was
  downloaded again after the update.
- **Owner:** the squares (130 px) are a little small for good recognition,
  and all clues on the page don't look pleasant: switch between Across and
  Down. **Decision:** new Midi pages (layout version 2, `midi-L2c…`) print
  the Across list in a panel below a larger grid (153 px squares for a
  10×9 Midi; clue text 28 px). **ACROSS** and **DOWN** tabs sit between
  REVEAL and CHECK; DOWN lays two pictures over the page (the Down list,
  and the tabs with DOWN chosen), drawn on the device and found again by
  position; ACROSS removes them. Ticks and crosses show for the list on
  show; CHECK keeps the list on show; the dialog lists every wrong entry.
  Midi pages made before keep every clue (version 1) and still work.

## 2026-12-05 — The Midi, on one page

- **Owner's request:** the Midi before Minute Cryptic.
- **Measured (cloud session, shape only):** `v6/puzzle/midi.json` and
  `midi/<date>.json` answer without the token in the Mini's shape; that
  day 10×9 with 35 clues.
- **Decision (owner's choice, of one page or grid + clue page):** one page.
  Squares shrink from 130 px in 5 px steps (not below 100 px) and clue text
  from 28 to 24 px until the clues, flowing Across then Down through two
  columns, end above the buttons. The Mini's page is unchanged (its
  template is byte-for-byte the same). Plan: `docs/history/MIDI-PLAN.md`.
- **Next (owner's idea):** explore switching the clue area between Across
  and Down on the one page.
- **Review (one lane):** no Mini regressions. Fixed: a Midi's template
  name records its layout (`midi-L1c<square>s<style>-…`) and CHECK uses it,
  since the square size depends on the clue text (a later build or a
  corrected clue in a re-downloaded feed would otherwise shift the
  squares); grids needing squares under 100 px are refused; tick boxes at
  least 30 px; the column split makes the taller column shortest; REVEAL's
  answer list scrolls with Done at the top; log labels say Midi.
  **Watch on the device:** strokes under 15×15 px are dropped as dots; at
  the Midi's smaller squares a short stroke could be dropped.

## 2026-12-05 — M3.5 device results: Wordle done

Evidence: the owner's log (build 1058) and a photo of the Mini's prompt.

- **Result:** Fix it on the left changed nothing and Check it (right,
  black) checked, on Wordle and the Mini. The Mini's grid prompt reads
  well and its columns line up (letter-spaced). A deliberately wrong
  letter showed in the grid before anything was judged, and Fix it kept
  the page as it was. Re-CHECKs with nothing rewritten went straight
  through without asking. After the update, the existing Wordle's feed
  was fetched again and checked.
- **Seen:** "Read two ways" lists squares where only the Down word misread
  a right letter (twice that day): useful as "the plugin
  wasn't sure here", even when the ink was fine.
- **Decision:** Wordle (M3) is done from the plugin's side, pending a last
  review pass and the owner's go-ahead for the pull request.
- **Final review (two lanes, M3.2–M3.5):** nothing leaked and nothing
  serious. Fixed: key pictures named by content only; logs carry no
  picture names or device messages; when a page's template can't be read
  (its version is a guess) CHECK scores but draws nothing; a state that
  couldn't be loaded isn't saved over; a dismissed question says so; one
  permission prompt at a time; REVEAL says why when it can't open.
  **Deferred** (to the user-flow review): the tile and key pictures live
  in `MyStyle/SupernotePuzzles` (up to 82 small files) because that folder
  is known to work; whether another folder works is unmeasured.

## 2026-12-05 — M3.4 device results: the dialog's buttons

Evidence: the owner's log (build 1054) and a photo of the Mini's prompt.

- **Result:** opening Puzzles after the update asked for file and network
  access; CHECK on the 29 Nov Wordle downloaded it again (422 ms) and
  checked it; today's Mini and Wordle were downloaded again the same way.
  A rewritten row was asked about again, an unchanged one not. Once more a
  read right after a write came back empty and the second read found all
  12 marks (the re-read works). The Mini's prompt (seven Across words)
  fits the dialog.
- **Found:** the buttons did the opposite of their labels. The firmware's
  "confirm" is the **right**, black button; the left one is "cancel".
  **Decision:** Fix it on the left, Check it on the right (also the
  highlighted button, which suits the usual answer).
- **Decision (owner's choice, of: grid on a screen, grid in the dialog,
  only the unsure squares):** the Mini's prompt shows the **grid in the
  dialog**: one line per row, letters as read, ■ for black squares, then
  "Read two ways:" listing squares whose Across and Down words read
  different letters ("3A/2D: X across, Y down"), the likeliest misreads.
  The dialog's font isn't fixed-width, so columns may not line up exactly.

## 2026-12-05 — Minute Cryptic: the address that loads the puzzle

Evidence: the owner's Burp export of the web game (read for addresses,
header names and the JSON's shape only; the copy was deleted after), and
one request from the cloud session without any cookie.

- **Measured:** `GET https://www.minutecryptic.com/api/daily_puzzle/today?tz=<IANA zone>`
  returns today's puzzle as JSON (content type text/plain): `puzzleId`,
  `date`, `clue` (a list of parts `{text, type}`), `answer`, `puzzlePieces`
  (one per letter), `letterRevealOrder`, `hints` (three, each
  `{text, type, colour, highlighting: [[start, end], …]}`), `par`,
  `setterName`, `parDetails`, `hasBonus`. No login: the browser sent only
  analytics cookies, and the same request with no cookie returns the same
  shape, hints included. `tz` picks which day is "today".
- **Measured:** by date (`/api/daily_puzzle/date/<date>`) answers 401: the
  archive needs an account. So only today's puzzle can be fetched, and a
  kept copy that an update clears can't be fetched again for an older day.
- **Decision (owner):** Minute Cryptic starts once Wordle is finished
  (one milestone at a time); plan in `docs/history/MC-PLAN.md`. Hints are shown in
  a prompt (the on-page dialog), not on a screen or printed on the page. Same rules as the NYT feeds: no cookies sent,
  the feed kept only in the plugin's folder, nothing from it logged or
  committed (tests use invented clues).

## 2026-12-05 — M3.3 device results; M3.4: confirm before checking

Evidence: the owner's log (build 1053) and photos of a 7×7 Mini and a
Wordle.

- **Result:** after the update, CHECK from the page said at once that
  Puzzles needs access again; opening Puzzles asked for file access. The
  next CHECK on the 29 Nov Wordle found its copy gone and tried to fetch it
  again, but failed in 72 ms: the update had also reset the **network**
  permission (Today's Wordle asked for it later; then fetching took
  157 ms). **Decision:** opening Puzzles also asks for network access, and
  a re-download without it says to open Puzzles instead of failing.
- **Result:** a 7×7 Saturday Mini fetched, drew (0.7 + 3.2 s) and solved
  after rewrites; a version 2 Wordle solved in 4.
- **Found (owner):** a misread letter costs a Wordle guess and marks a
  right Mini answer wrong. **Decision (owner's
  request):** CHECK first shows what was read and asks "Is this what you
  wrote?" with **Check it** / **Fix it** (the firmware's two-button
  dialog, on the page). Wordle asks about rows that are new or rewritten;
  the Mini shows its Across words (every square is in one) when they
  changed. Fix it changes nothing. What the owner confirmed is remembered,
  so CHECK doesn't ask twice about the same reading. The prompt shows only
  the owner's ink as read, never anything from the answer, and isn't
  logged.
- **Measured (M3.4 test):** the firmware's "confirm" is the right-hand
  button; a dismissed dialog counts as Fix it after 2 minutes.

## 2026-11-29 — M3.2 device results; M3.3: surviving updates

Evidence: the owner's logs (builds 1042–1052) and photos of a solved
version 2 Wordle.

- **Result:** the legend and keyboard work; keys shade by the best result
  per letter; every CHECK replaced the last set of pictures (found by
  position), none piled up; REVEAL → Back kept them. The note copies each
  placed picture to `/storage/emulated/0/.data/plugin/<number>.png`. CHECK
  took 1.3 s with one row, 3.7 s with five: "fast enough for now".
- **Found:** installing a build empties the plugin's private folder:
  build 1052 had neither the Mini nor the Wordle that 1042 and 1049 kept,
  so the Mini said "not a puzzle" and the old Wordle couldn't CHECK.
  **Decision:** when a kept feed is gone, CHECK and REVEAL fetch that
  date's feed again (both can be fetched by date) and keep it; offline,
  the dialog says so. (Rejected for now: keeping feeds in shared storage,
  where the owner's file browser would show them.)
- **Found:** an update also resets the permissions; CHECK from the page
  then waited 2.5 minutes for a prompt that only shows with the Puzzles
  view open. **Decision:** page buttons never prompt; they say to open
  Puzzles, and opening Puzzles asks for missing file access.
- **Found:** once, the read right after a write found none of the 12 new
  marks, though the next CHECK found them all. **Decision:** read up to
  three times before saying some shading may not have landed.

## 2026-11-29 — M3.0/M3.1 device results; M3.2: legend and keyboard

Evidence: the owner's P10 photo, the Wordle log (build 1049) and a photo of
a solved Wordle.

- **P10 result:** all four tiles (solid and see-through, light and dark)
  look the same, and ink stays readable on all of them, whether written
  before or after the shading: the note draws ink above pictures.
  **Decision:** solid tiles (the P6 greys); nothing gained from alpha.
- **M3.1 result:** Today's Wordle worked end to end: feed 10.4 s on the
  first request, page drawn 0.7 s + encoded 1.8 s, every row read as a
  word, solved in 6; reopening the note fetched nothing; the log held counts
  only. **But** each CHECK removed only the hairline, never the earlier
  tiles: the note reports another path for a placed picture than the one
  given, so tiles found by path were never found, and piled up (invisible,
  as the same grey on the same grey).
- **Decision:** Wordle finds its pictures by position: a picture exactly
  (±2 px) on a tile square or a key is ours. The note reads a picture's rect
  back exactly (M0 P6). The next CHECK on an older Wordle note clears the
  pile. CHECK logs the path the note reports for one picture.
- **Decision (owner's request):** the page (version 2) prints a legend
  under the title (dark: right letter, right place; light: in the word,
  another place; faded key: not in the word) and a keyboard under the grid.
  CHECK lays a picture over each tried key: dark, light, or the letter
  faded. Key pictures are drawn on the device by the page renderer (so they
  match the printed keys) and kept, at most 78. Template names carry the
  version (`wordle2-<date>-<id>`); version 1 notes keep their geometry and
  still work, without a keyboard.
- **Decision:** tidying the REVEAL tap mark leaves tiles and keys alone (it
  only removes the tap mark and redraws the hairline).

## 2026-11-29 — Minute Cryptic: the website's own data (owner's choice)

- **Decision (owner):** Minute Cryptic puzzles come from
  minutecryptic.com's own (unpublished) addresses, for the owner's personal
  use. The owner accepts that they can change without notice and may be
  against the site's terms. It comes after Wordle (one milestone at a time).
  As with the NYT: no login cookies sent, puzzle text kept only on the
  device, never logged, never committed.
- **Measured (structure only, from the cloud session):** the requests the
  owner captured (`/puzzles?view=clues`, `/puzzles` with `rsc: 1`) answer
  200 with a Next.js server-component payload of the page layout (about
  3 KB): no clue, hint or answer fields. The home page HTML (22 KB) has
  none either, so the puzzle loads by another request.
- **Next:** the owner captures the request that loads today's puzzle;
  then a device probe logs its shape, as P8 did for the NYT.
- **Rejected for now:** reading the site's JavaScript to guess the address.

## 2026-11-29 — M3.1: Today's Wordle

- **Decision:** Puzzles → Play → **Today's Wordle** fetches
  `/svc/wordle/v2/<local date>.json` without the token, keeps it in the
  plugin's private folder (the first good copy per date wins; a damaged
  copy is replaced), draws the page on the device and opens
  "Wordle - YYYY-MM-DD". A feed for another day is refused. Offline, a kept
  copy for today is used.
- **Decision:** CHECK reads each written row as a word, then reads any
  square the word didn't settle on its own. Letters are taken at face value;
  only clear look-alikes become letters (`0`→O, `6`→G…). An unclear one
  (`1` could be I, L or Y) leaves the row unscored, and the dialog asks for
  a fix. Unlike the Mini there's no answer to match a look-alike against.
- **Decision:** Tiles are picture elements (222 px) over the square's
  inside: dark for right place, light for in the word. Rows after the
  solving row aren't scored. The page is the source of truth: tidying a
  REVEAL tap mark redraws the tiles found on the page.
  The tile style is see-through until P10 says otherwise.
- **Decision:** REVEAL shows the answer on a finger-only screen after a
  confirm, never on the page. State remembers that it was shown.
- **Decision:** The log holds counts only for Wordle: per row, how many
  squares were inked and read, and correct+present counts. The dialog text
  (it shows the guesses) is no longer logged by the runner for Wordle CHECK
  or the menu's CHECK (`RunOptions.logSummary`).
- **Review (M3.1):** our tiles are found by their file path, which the
  device hasn't been seen to report back yet (P10 now logs it). Until then
  CHECK adds no tiles if pictures sit on the squares that aren't recognised
  as ours (no stacking), reads the page again after writing and says when
  tiles didn't all land, and makes all tiles or none. A page added to a
  game note (another template) is just page: its button spots don't fire,
  for the Mini too. "Solved in N" counts guesses, not rows.
- **Accepted:** the menu's "CHECK this puzzle" no longer logs the Mini's
  dialog text either (the printed button still does).
- **Rejected:** Matching a look-alike against the answer (the answer would
  decide what was read); showing the answer on the page.

## 2026-11-29 — M3 starts: Wordle feedback and guesses

- **Decision (owner):** Wordle feedback fills the squares with grey: dark
  grey (`#9d9d9d`, P6's dark tile) for the right letter in the right spot,
  light grey (`#c9c9c9`) for a right letter in another spot.
- **Pending P10:** whether a tile hides ink written before it; solid tiles
  versus see-through ones (black with alpha `255 − grey`).
- **Decision (owner; replaced 2026-12-10 by the NYT's word list):** No
  guess is refused. The NYT checks guesses inside
  the web game against its own word lists; there is no endpoint to submit
  a guess to, and a bundled list could deny words the NYT accepts. Every
  written row is scored, and the dialog shows what was read.
- **Rejected:** Capturing the web game's traffic (it would carry the
  owner's login cookies and shows no per-guess request); a bundled word
  list.

## 2026-11-29 — M2.1 device results: M2 done

Evidence: the owner's `log-latest.txt` (build 1042, 19:24–19:27) and a
photo of the solved Mini. The owner: "everything is good, the speed is
acceptable".

- **Result:** Today's Mini fetched the feed (11.4 s on the first request of
  the session, 58 ms after), drew the 5×5 page in 0.9 s, encoded it in
  2.8 s (was 7.2 s), wrote it in 0.4 s, created and opened the note. CHECK
  read every Down entry as a row and solved it; REVEAL's triangles landed
  on the revealed squares; a second Today's Mini reopened the same note
  without fetching a new copy of the puzzle. No clue text or answers in
  the log.
- **Decision:** M2 (live Mini) is done. The token stays unsent (not needed).

## 2026-11-29 — M2.1: Today's Mini

Evidence: the owner's "Show log" photos of build 1037 (P8 shape and P9
timings).

- **Measured:** the v6 Mini feed is `{body: [{dimensions, cells, clues,
  clueLists, board, SVG}], publicationDate, constructors, id, …}`; cells are
  row-major, `{}` for a block, else `{answer, clues, label?, type}`; clues are
  `{cells, direction, label, text: [{plain}]}`. P9 on the Manta: drawing
  1.3–1.6 s, encoding 7.2 s, base64 0.35 s, writing 0.2 s, 205 KB.
- **Decision:** Puzzles → Play → **Today's Mini** fetches `mini.json` without
  the token, names the puzzle by the feed's
  `publicationDate` (`nyt-YYYY-MM-DD`, note "Mini - nyt-YYYY-MM-DD"), keeps
  the feed in the plugin's private folder, draws the page on the device and
  opens a note on it. An existing note for that date is reopened. Offline
  (or refused), the newest kept Mini is opened, saying which day it is. CHECK and REVEAL find NYT
  puzzles through `src/puzzles/repository.ts`.
- **Decision:** Clue text steps down 32 → 28 → 24 px until both lists end
  above the buttons (for 7×7 Minis); the sample still fits at 32, so its
  page is unchanged.
- **Decision:** The encoder writes rows as runs of equal grey values with
  closed-form Adler-32 and a 32-bit bit buffer: 229 ms for the sample with
  the JIT off (was 536), so a few seconds rather than 7 on the Manta.
- **Decision:** "Write log now" also writes the whole session to
  `log-latest.txt` (the owner's log.txt had lost its lines while "Show log"
  had them).
- **Review (M2.1):** The token is **not sent at all** for now. React
  Native's HTTP stack (OkHttp) follows redirects, including to other hosts
  and to http, and re-sends a Cookie header, so a redirect could carry the
  token away before the plugin could refuse the answer. The feed works
  without it (P8); a 401/403 now says the token can't be sent safely yet.
  It stays importable for a later native request that refuses redirects.
  P8 no longer sends it either, and keeps nothing.
- **Review (M2.1):** The first feed kept for a date is never replaced (a
  printed page and CHECK must use the same puzzle); a feed kept under the
  wrong date is not used; if the feed can't be kept, no note is made; a
  Mini whose clues don't fit above the buttons even at 24 px is refused;
  the parser also refuses a numbered square without a letter, a repeated
  clue, and clue squares that differ from the grid's entries.
- **Not handled yet:** rebus squares (a clear message instead); a note
  whose kept feed was lost (plugin data cleared) can't be checked until
  that day's Mini is fetched again.

## 2026-11-29 — M2 starts: token import, drawing pages on the device

- **Decision (owner):** The NYT token (the `NYT-S` cookie value) arrives as
  `MyStyle/SupernotePuzzles/nyt-s.txt`, copied over USB. "Import NYT token"
  cleans it (space, quotes, a leading `NYT-S=`), accepts only a cookie
  value, stores it in the plugin's private folder and deletes the shared
  file. Never logged, not even its length; "Forget NYT token" deletes it.
- **Rejected:** Typing it on the device (long, easy to mistype).

- **Decision:** Live puzzles are drawn on the device by a pure TypeScript
  renderer: the layout's shapes go into an 8-bit grey buffer (boxes and
  lines snapped like the SVG renderer; text from a 4-bit glyph atlas of
  Libre Franklin rendered by resvg at development time, ~500 KB) and are
  encoded as an 8-bit RGB PNG with a small built-in deflate (fixed Huffman,
  runs at distance 1 or 3, "Up" row filter).
- **Why:** No new native module; the same layout code and font look as the
  M1 templates; testable in Jest. The sample Mini drawn this way differs
  from resvg's by 0.75/255 on average (text has no kerning); it takes
  ~50 ms to draw and ~0.4 s to encode in Node, 205 KB as PNG.
- **Rejected for now:** `react-native-view-shot` (native, off-screen
  rendering in the plugin host unknown), a Kotlin canvas module, and
  rasterising font outlines on the device.
- **Review (M2.0):** HTTP goes through `XMLHttpRequest` with
  `withCredentials = false` (React Native otherwise uses the host app's
  shared cookie store: it could save an NYT-S cookie outside the plugin or
  replace our Cookie header) and a native timeout instead of a JS timer.
  The token is only ever sent to www.nytimes.com and not after a redirect
  elsewhere. The shape log folds data-like keys (all capitals, ids, maps
  with many keys). Rows equal to the row above are encoded as one run:
  ~0.5 s for a page with the JIT off (was ~3.3 s).
- **First device results (build 1037, 2026-11-29, from the owner's
  screenshots; the log file came back without them):** P8 got HTTP 200 and
  the same 21,492-character JSON three times (no token, the cookie, the
  header; 50–73 ms), and by date too: with `X-Games-Auth-Bypass: true` the
  Mini needs no token today. P9 drew the sample Mini on the Manta and it
  looks the same as the M1 page. The token import couldn't delete
  `nyt-s.txt` (another app's file in shared storage): deletion now falls
  back to the SDK's `FileUtils.deleteFile`, and the owner deletes it by
  hand otherwise.
- **Pending:** the JSON shape and P9's timings (in the log); why the log
  file stopped after start-up ("Write log now" now re-indexes the file for
  USB and shows any write error).

## 2026-11-28 — M1.3 device results; Undo limit accepted

Evidence: the owner's `log.txt` of 2026-11-28 22:15–22:25 (build 1030),
three screenshots of CHECK after a Z, a "7" and a "?" were written in the E
of TILES, and the owner's Undo answers from the P6 steps.

- **Result:** Every Down entry was read as a row and mapped. A Z was marked
  wrong ("read Z"), a 7 wrong ("read T": the verdict is right, the reading
  isn't), a "?" listed as "couldn't read". Rewritten Down answers, including
  an I written as a single slash, were read right. CHECK takes ~7 s.
- **Measured (Undo after each kind of page write):** after inserts Undo is
  offered but does nothing (the owner's scribble stays); after
  `batchUpdatePageElements` Undo isn't offered at all; after a lasso delete
  the first Undo brings our deleted marks back and the next does nothing.
  The SDK has no undo or history API.
- **Decision:** Accept it: every page write by the plugin (CHECK, a reveal,
  tidying a pen tap on a button) is an Undo checkpoint. Strokes written
  before it can't be undone; erase them instead. Keep
  `batchUpdatePageElements`: it is the only method that leaves no dead Undo
  entries and can't bring stale marks back.
- **Why:** It is a limit of the note app's Undo with plugin writes, not
  something the plugin can repair, and marks on the page are the core of
  the feedback. Undo within one writing session (between checks) is
  unaffected as far as we know.
- **Rejected:** Lasso deletes (Undo resurrects stale marks); insert-only
  marks (old marks can't be removed, Undo still dead); no page marks at all
  (loses the main feedback); dropping the tidy after closing REVEAL (owner
  asked for it; a finger tap on REVEAL leaves no mark to tidy).

## 2026-11-28 — M1.2 device results (M1.3)

Evidence: the owner's `log.txt` of 2026-11-28 21:44–21:55 (build 1028) and a
screenshot of the solved Mini.

- **Result:** CHECK solved the whole grid in the owner's usual hand (A, serif
  I, V) with no false ✗; tidying after closing REVEAL removed the tap mark
  (a tap that moved 20 px too).
- **Decision:** CHECK reads each Down entry laid out as a row (moving the
  plugin's private copies, never the page) and falls back to the column when
  the row reading doesn't map or the copies can't be moved. Across still
  outranks Down.
- **Why:** P7 on the device: Down answers as columns 16/23 squares right, as
  rows 21/23 (22 counting a ✓ look-alike for V); 1D went from 0/4 to 4/4.
  setRange's end index is inclusive; moving the sample points was enough
  (the recognition points weren't needed); the page was unchanged
  (43 strokes compared).
- **Rejected:** Making Down rows equal to Across: one run of data; Across
  needs no moving and read every square right.

- **Finding:** After CHECK the owner can't Undo any more (resolved in the
  entry above: accepted as a limit).

## 2026-11-28 — M1.1 device results (M1.2)

Evidence: the owner's `log.txt` of 2026-11-28 20:44–20:54 (build 1024) and
two screenshots of the Mini after CHECK.

- **Decision:** Across readings outrank Down readings, which outrank a square
  read alone. An Across letter decides; if it isn't the answer but Down reads
  the answer, the square alone breaks the tie (else "couldn't read"). With no
  Across letter, a Down letter that is the answer decides; one that isn't is
  checked against the square alone, which can still find the answer.
- **Why:** A Down entry comes back as a column of one-letter lines
  ("S\nT\nt\nT", "S\nE\nr\nE\nN"): no word context, so it reads about as
  badly as a square alone. On the device A was read "t" and V "r" in Down
  words and marked wrong, while Across read them right or not at all. A
  different letter is very rarely read as exactly the answer, so a reading of
  the answer counts for more than a reading of another letter.
- **Rejected:** Treating lowercase readings as doubtful: M0 read correct
  capitals as "p", "v", "s" and a whole word as "lantern".

- **Decision:** Any visible character that isn't a letter, a look-alike or
  noise (".", ",", quotes) can hold an unreadable square's place in an entry.
  Unmapped entries log their shape with letters hidden ("+ AAAA").
- **Why:** 7A came back "+ LIVE" (A as "+"), so the whole entry failed to map
  and L, I, V lost their Across readings (the serif I then went unread).
  M0 also read H as "#".

- **Decision:** Tap marks are strokes under 60 px (was 15 px) wholly inside a
  printed button; they are tidied with our marks, and also when the reveal
  screen closes without a reveal. Larger strokes on a button are left alone
  and their sizes logged.
- **Why:** The owner reported marks left on REVEAL. Taps that moved 8–12 px
  left marks over 15 px; the tap detector accepts up to 50 px of movement.
- **Rejected:** Removing any stroke on a button whatever its size.

- **Decision (review):** Entry readings are logged only as masked shapes
  ("+ AAAA"), also for wrong entries; the letters read at wrong squares are
  still logged square by square. A square is read alone whenever no word gave
  it a letter (look-alikes included), so the two judging functions agree (an
  exhaustive test checks it). Marks are never redrawn from a saved state that
  failed to load.
- **Why:** A wrong entry's raw reading also holds the letters of its right
  squares, which are answers. Redrawing from an empty state wipes every tick
  and cross.
- **Accepted risk:** With wider placeholders, a word where one letter is
  dropped and a stray symbol added elsewhere can shift a letter into the
  wrong square; with a doubled letter (BOOK) that can count a wrong square as
  right. It needs all three at once. Guarding against it brings back false ✗
  for Down misreads (the owner's V).

- **Pending P7:** Reading a Down entry as a row by moving the plugin's private
  copies of its strokes (`setRange` on the element cache; never the page).
  How `setRange` counts its end index is learnt first on scratch strokes the
  plugin creates; every write is read back and the run stops if a copy can't
  be put back. If the device reads rows much better, CHECK will read Down
  entries that way.

## 2026-11-28 — M1 device results (M1.1)

Evidence: the device log and screenshots of 2026-11-28 (not kept in the repo) (M0
re-run and M1 test on the owner's Manta).

- **Decision:** Word readings outrank single-square readings. A square is
  read on its own only when no word gave it a reading, or its across and down
  words disagree; then the single reading may only pick between those two
  letters. A "-" (or "_", "?") in a word reading holds the place of a letter
  that couldn't be read, when that makes the word fit its squares.
- **Why:** On the device ALIVE, TOKEN and ALIKE were marked wrong although
  the across words were read right ("A LI VE", "TO KEN"): 3D came back
  "A L I K -", so its squares were read alone, giving I→T and K→V, and the
  single reading overrode the word. Probe re-run: rows read whole and mapped
  back were 50/52 and 29/30 right, single squares 43/52 and 26/34.
- **Rejected:** Forgiving I/T or K/V (would mark real mistakes right).

- **Decision:** A printed button fires only when `canHandwrite()` answers
  `true`. An error counts as "not on the page".
- **Why:** In the file manager's New Folder screen the on-screen keyboard
  sits over TAP; `canHandwrite()` answered error 118 ("handwriting app is not
  open") and the old guard let errors through.

- **Decision (owner's choice):** Keep finger and pen taps on printed buttons.
  The plugin can't tell a tap on the floating toolbar from a tap on the page,
  so the owner keeps the toolbar away from the buttons.
- **Rejected:** Pen-only buttons confirmed by the tap's ink dot; a finger
  double-tap.

- **Decision (owner's choice):** Tidy pen-tap dots: strokes under 15 px
  inside a printed button area are removed together with our marks whenever
  CHECK or REVEAL redraws them. No other ink is ever touched. (Owner's
  change, 2026-12-07: on a Midi with one list at a time, ticks in the clue
  boxes are taken in too; see that entry.)

- **Decision:** Drop the "fineliner" recognition experiment.
- **Why:** 0 of 52 squares read differently: the firmware ignores a pen
  type changed on the plugin's copy of a stroke.

- **Decision:** Mini grid lines 4 px (owner's choice from the P3 strip on
  the re-run); clue numbers stay small and bold.

- **Note:** The tick marks along the top and left edges of the probe pages
  are the printed ruler (every 100 px), not a background showing through;
  the page fits the Manta exactly.

## 2026-11-28 — M1 review: stricter reading, no answers, marks by style

- **Decision:** A letter the recogniser returns is always taken literally
  (case-insensitive); only non-letter look-alikes measured in M0 (0→O, 2→Z,
  5→S, 8→B, 6→G, >→D, ✓→V, ✗/×//→X, 1//→Y) are forgiven, and only when no
  letter was read for that square. If across and down read different letters,
  the square is read on its own to decide; if that fails it is "couldn't
  read", never right.
- **Why:** Forgiving "1" for I or L, or "v" for K, would mark a wrong letter
  right (e.g. I written where L belongs) — a false ✓ is the worst failure.
- **Rejected:** The first M1 table (I←1/l/|/!, L←1/|, K←v).

- **Decision:** Logs and dialogs may show what the recogniser read from the
  owner's own ink (for wrong squares and entries), never a puzzle answer.
  Right squares are logged by status only; a look-alike that passes is shown
  as what was read, not as the answer. Answers appear only on the REVEAL
  screen after confirmation.
- **Why:** M1 review found answers in the log and a look-alike pass showing
  the answer letter in the dialog. Refines "No answers in logs".

- **Decision:** Our marks are recognised by style and place: straight
  fineliner (penType 10) lines in black, dark grey or white, inside a mark
  zone. New marks are created first; old ones are found right before the
  batch update, and only if the same note and page are still open. Grey
  reveal triangles found on the page count as reveals even if the saved state
  was lost (e.g. after reinstalling).
- **Why:** The owner's own shapes in a clue box must never be deleted, and
  element numbers can shift if the owner edits while CHECK runs.

- **Decision:** Defer the floating-toolbar guard. A toolbar tap over CHECK
  only runs a check; over REVEAL it only opens the Reveal screen, which needs
  a confirmation before showing anything. Revisit if it annoys in practice.
- **Why:** Both outcomes are harmless; a long-press would make every real
  tap slower.

## 2026-11-27 — M0 device results (Manta, Chauvet 3.31.45)

Evidence for all entries below: `docs/history/M0-RESULTS.md`.

### Recognition: read whole entries, not single squares

- **Decision:** Recognise a whole entry (an across or down answer, a Wordle
  row) in one call and map its letters back to the squares in order when the
  count matches. Read single squares only as a fallback. Normalise
  look-alikes (0→O, 1→I, 2→Z, 5→S, ✗/×→X, ✓→V) before comparing, and when
  checking against a known answer, count a look-alike of the right letter as
  right. Always show what was read.
- **Why:** Words on lines were 4/4 and entries like "help", "dog", "hello"
  were read correctly, while the same letters alone failed 18–31% of the time
  (blank for I, L, O, U, J; digits and symbols for O, Z, Y, X, D, V). Reading
  per entry is also faster (one ~0.5 s call instead of one per square).
- **Rejected:** One call per square (75–82% and slow); our own A–Z
  classifier for now (try the cheaper fixes first; M1 can also test changing
  the pen type to fineliner before recognising).

### Coordinates: convert pen-up, trust getElements

- **Decision:** Treat `getElements` points as page pixels. Treat
  `event_pen_up` points as EMR and convert them (the formula in
  `src/ink/frame.ts`). Keep frame detection as a guard.
- **Why:** Measured with a printed target: `getElements` px, pen-up EMR, the
  conversion matched to 0.5 px. Lasso strokes are penType 4 at pen-up.
- **Rejected:** Assuming 0.2.3 made pen-up px; `getLastElement()` (returned
  a different stroke).

### Marks: geometry and placed pictures; no insertImage

- **Decision:** Draw ✓/✗ and lines with `insertGeometry` or geometry
  elements, and shaded tiles with picture elements that carry a rect, through
  `insertPageElements`. Don't use `insertImage`.
- **Why:** Geometry and placed pictures land exactly. `insertImage` puts the
  image in the middle of the page and it vanishes on the next page edit.
- **Rejected:** `insertImage`; zig-zag fills.

### Removing our marks: batch update, lasso as fallback

- **Decision:** Replace or remove our own marks with
  `batchUpdatePageElements` (delete our numbers, insert the new marks, in
  one call). Keep the lasso route as a fallback. Only ever target geometry
  and pictures we placed, inside a known area; never strokes (exception
  from 2026-11-28: pen-tap dots inside the printed buttons). Don't call
  `setLassoBoxState(2)` after `deleteLassoElements` (904). Never
  `deletePageElements`.
- **Why:** Both routes persist after reopening the note. Plugin inserts
  aren't on the owner's Undo stack, and batch removals aren't either, so the
  owner's Undo stays about their own ink and doesn't resurrect stale marks;
  lasso removals are undoable, which would bring old ✓/✗ back. The batch
  call is also one atomic step.
- **Rejected:** Lasso as the main route (undo brings marks back, and the
  lasso can clash with the owner's own selection).
- **Supersedes:** "Removing our own marks is unresolved".

### Saving

- **Decision:** Still don't save during play, but saving is no longer
  feared: on 3.31.45 `saveCurrentNote` doesn't reset Undo.
- **Why:** The owner undid a scribble written before a save.
- **Supersedes:** "Don't save the note during normal play" (its reason was
  Snap's measurement on older firmware).

### Page buttons need a guard against the floating toolbar

- **Decision:** Keep page buttons and the `getCurrentFilePath()` +
  `canHandwrite()` guard (both behaved correctly), but M1 must stop a tap on
  the floating toolbar firing a printed button underneath it.
- **Why:** With the toolbar moved over TAP, tapping its icons fired TAP;
  `canHandwrite()` stayed true.
- **Options for M1:** put buttons where the docked toolbar can't sit, require
  a short hold, or ignore a tap that lands while the toolbar is over the
  button (if detectable).

### Template style

- **Decision:** Grid lines 3 px, clue numbers 18 px; greys #9d and #c9.
- **Why:** The owner's choice from the P3 sample strip.

### Install

- **Decision:** Install the CI artifact as downloaded (no unzipping) with Add
  Plugin. Every CI build has a higher `versionCode`.
- **Why:** The device unpacks the artifact. "The plugin version is too low"
  means the installed build's `versionCode` isn't lower.

## 2026-11-27 — Log file only after FILE:WRITE; pages identified by template

- **Decision:** The log file in `Document/` is attached only after FILE:WRITE
  is granted (checked silently at start-up, asked for on the first menu
  action); until then lines wait in memory and the menu's **Show log** works.
  Probe pages are identified by their template name (`<page id>-<sha>.png`),
  falling back to the page index.
- **Why:** `Document/` is a permission-gated folder (M0 review). The order of
  pages added with `insertNotePage` isn't documented, so the page index alone
  could pick the wrong layout.
- **Rejected:** Writing the log at start-up; trusting the page index.

## 2026-11-27 — No answers in logs

- **Decision:** Logs and probe output never contain puzzle answers (Wordle
  solution, crossword fills, Connections groups). They log status, sizes,
  field names and lengths only.
- **Why:** The owner plays these puzzles daily and sends logs back.
- **Rejected:** Logging the raw JSON for debugging.

## 2026-11-27 — versionCode from the CI run number

- **Decision:** CI sets `versionCode` to `1000 + GITHUB_RUN_NUMBER` and
  `versionName` from `package.json`. Tags must be `v<package.json version>`.
- **Why:** The device only upgrades when `versionCode` rises; doing it by hand
  is easy to forget.
- **Rejected:** Manual bumps (Snap); `MAJOR*10000+MINOR*100+PATCH`
  (sn-dictionary), which doesn't change between builds of the same version.

## 2026-11-27 — Don't save the note during normal play (pending P6)

- **Decision:** Reading strokes and inserting marks never calls
  `saveCurrentNote`.
- **Why:** Snap measured on a Manta that saving resets undo. Ink2Task and
  Scribble see unsaved ink through `getElements` without saving.
- **Rejected:** Tables' save-before-every-read pattern.

## 2026-11-27 — Removing our own marks is unresolved (pending P6)

- **Decision:** Never call `deletePageElements`. M0 measures two removal
  routes on the Manta: lasso (`lassoElements` → `getLassoElements` →
  `deleteLassoElements` → `setLassoBoxState(2)`) and
  `batchUpdatePageElements` (delete + insert). The choice waits for P6.
- **Why:** `deletePageElements` unbinds the plugin (Tables) and clears undo
  (Snap). Scribble saw lasso deletes not persist on a Manta; Tables saw error
  904. `batchUpdatePageElements` can't do a pure delete (empty insert → 106).
- **Rejected:** `PluginFileAPI.deleteElements` (file-level, not undoable,
  needs a reload).

## 2026-11-27 — "Is this a puzzle note?" guard (pending P4)

- **Decision:** A page-button tap only acts when `getCurrentFilePath()` is a
  puzzle note **and** `canHandwrite()` isn't `false`.
- **Why:** Ink2Task found `getCurrentFilePath()` returns the last note the
  plugin touched, not necessarily the one on screen, and that taps on the
  top menu overlay pass through to the page (`canHandwrite()` is `false`
  for those on a Manta).
- **Rejected:** Path check alone (design v0.2).

## 2026-11-27 — Plugin identity

- **Decision:** `pluginKey` and `app.json` name `SupernotePuzzles`; display
  name "Puzzles"; a fixed `pluginID` committed in `PluginConfig.json`. The
  probes stay in the product as the Probes screen.
- **Why:** The key can't change later without becoming a different plugin,
  and the `.snplg` file name must equal it. The template's build script makes
  a new random `pluginID` on every clean build unless the config is committed.
- **Rejected:** A separate throwaway probe plugin.

## 2026-11-27 — M0 templates are rendered at development time

- **Decision:** `src/layout/` (pure TS) defines every rectangle; `src/render/`
  turns a layout into SVG; `scripts/render-templates.ts` rasterises the SVG
  with resvg (Libre Franklin, OFL) into 1920×2560 8-bit RGB PNGs (the format
  Ink2Task uses on a Manta) and embeds them as base64 in
  `src/assets/templates.generated.ts`. On the device they are written to
  `MyStyle/SupernotePuzzles/` with react-native-fs and used by `createNote`.
- **Why:** Every M0 page is static, and the same layout module drives the
  renderer, the stroke-to-box mapping and the tap zones. It needs no native
  rendering dependency.
- **Rejected for now:** `react-native-view-shot` (InkGames; no 1:1 pixel
  control, another native module) and a Kotlin Canvas module. How to render
  live puzzles on the device is decided in M1/M2.

## 2026-11-27 — react-native-fs for files

- **Decision:** Use `react-native-fs` 2.20.0 to write template PNGs, the log
  file and (later) state JSON.
- **Why:** The SDK has no text-file write. Ink2Task uses exactly this version
  on a Manta for templates. The PluginHost doesn't provide it, so the build
  compiles native code (`app.npk`, `reactPackages`), and CI checks that.
- **Rejected:** Our own Kotlin file module (Tables' approach) for now.

## 2026-11-27 — SDK 0.2.3 and page-pixel coordinates (pending P2)

- **Decision:** Pin `sn-plugin-lib` ^0.2.3 and treat stroke, geometry and
  picture coordinates as page pixels (Manta page 1920×2560). `src/ink/` keeps
  an EMR detector and converter as a fallback.
- **Why:** 0.2.x switched coordinates to page pixels (SDK source,
  `Element.ts`). Every reference plugin is on 0.1.65, where stroke points are
  EMR, which explains the EMR findings in the survey. Scribble still saw EMR
  pen-up points with 0.2.3 on the A5X firmware line.
- **Rejected:** The template's `^0.1.19` pin.

## 2026-11-27 — Target device and firmware

- **Decision:** Build and test against a Supernote **Manta** running
  **Chauvet 3.31.45**, using `sn-plugin-lib` ^0.2.3.
- **Why:** That is the owner's device and current firmware. The plugin system
  needs 3.30.45 or later. The SDK has no firmware-version call, so logs carry
  the version as user-reported.
- **Rejected:** Supporting the A5X/A6X line or Nomad for now. The layout code
  stays size-agnostic so they can be added later.

## 2026-11-27 — Repository

- **Decision:** The project lives in `IRKnyazev/sn-word-games`. The design
  docs from the planning chat (`DESIGN.md` v0.2, `PLUGIN-SURVEY.md`) are
  committed unchanged as the starting point.
- **Why:** It's a dedicated repo, so CI and releases stay clean.
- **Rejected:** Building inside an unrelated existing repo.
