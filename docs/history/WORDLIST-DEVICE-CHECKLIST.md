# Wordle: guesses must be in the NYT's word list (about 10 minutes)

Superseded by [FINAL-TEST-PLAN.md](../FINAL-TEST-PLAN.md) (part W).

Use the newest build; it also has everything in
[PRINT-DEVICE-CHECKLIST.md](PRINT-DEVICE-CHECKLIST.md) (REVEAL in grey,
reading ahead), so you can do both in one session. What's new:

- **CHECK takes a guess only if the NYT's Wordle would.** The plugin
  downloads the web game's own list of accepted guesses (14,855
  words) and keeps it privately on the Manta. A row that isn't in it
  isn't asked about, scored or printed, and doesn't use a guess; its ink
  stays so you can erase it. The answer is always taken.
- Today's Wordle downloads the list the first time (and again when it is
  over a week old). Installing the update empties the plugin's private
  folder, so the first Today's Wordle after it downloads the list again.

## Steps

1. Install the newest green CI build from the `documents` branch
   (Artifacts, don't unzip, Add Plugin), restart. Wi-Fi on.
2. Puzzles → **Today's Wordle**. Did it open as usual? Roughly how long
   did it take (the list adds one download of about half a megabyte)?
3. In an empty row write **XXXXX** (or **BCDFG**: not words in the NYT's
   list), tap CHECK.
   - No "Is this what you wrote?" for that row?
   - The result says "Row N was read as XXXXX, which isn't in the NYT's
     word list, so it wasn't counted (no guess used). …"?
   - Its ink still there, no greys printed, the keyboard unchanged?
4. Erase it and write a real word (not the answer, if you know it) in
   that row, tap CHECK. Asked to confirm, then scored and printed as
   before?
5. **Offline:** Wi-Fi off. Write another non-word in the next row, tap
   CHECK. Refused the same way, with no wait for the network? (The kept
   list is used.)
6. Wi-Fi on again. If a word you know the NYT's game takes is refused,
   or one it refuses is taken, write it down (the word is fine to tell
   me; the log won't show it).
7. Puzzles → **Write log now**, copy the `log-session-…txt` file and
   upload it. It should have a line `[word list] found` with
   `"words":` 14,855 or close; no words or addresses.
