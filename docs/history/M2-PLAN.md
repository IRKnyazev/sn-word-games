# M2 plan — live Mini

Goal: Puzzles → Play → **Today's Mini** fetches the day's NYT Mini with the
owner's own subscription, prints it as a note page, and CHECK and REVEAL
work exactly as in M1. Started 2026-11-29, after M1 was merged.

Owner decisions so far:

- **2026-11-29:** The NYT token (the `NYT-S` cookie) arrives as a text file,
  `MyStyle/SupernotePuzzles/nyt-s.txt`, copied over USB. The plugin imports
  it once into its private storage and deletes the file.

## What has to be learnt first (M2.0, one device session)

1. **How the Mini is served.** The endpoints are unofficial and the JSON
   isn't documented anywhere reachable. Community notes give
   `https://www.nytimes.com/svc/crosswords/v6/puzzle/mini.json` (today) and
   `…/v6/puzzle/mini/YYYY-MM-DD.json`, with an `X-Games-Auth-Bypass: true`
   header and the token sent either as a `Cookie: NYT-S=…` or an `nyt-s`
   header. **P8** tries those variants and logs, for each, the status,
   content type and size, and for the first JSON answer its *shape*: keys,
   types, array lengths, small numeric codes and what kind of text a field
   holds (one capital letter, digits, words). It never logs text, clues,
   answers or the token. The JSON itself is kept in the plugin's private
   folder so M2.1 can be built and tested on the device without fetching
   again.
2. **Drawing a page on the device.** M1's pages are drawn at development time
   (resvg in Node). A live puzzle has to be drawn on the Manta. Plan: a pure
   TypeScript renderer that draws the same layout shapes into a pixel buffer
   (rectangles for the grid and boxes; text from a glyph atlas of Libre
   Franklin, rendered by resvg at development time so letters look the same
   as now) and encodes an 8-bit RGB PNG with a small built-in deflate. No new
   native module, and it can be tested in Jest against the resvg page.
   **P9** draws the sample Mini this way on the device and opens it next to
   the M1 page so the owner can compare.
   - Rejected for now: `react-native-view-shot` (native module; whether it
     can render off-screen inside the plugin host is unknown); a Kotlin
     canvas module (more native code); rasterising the font outlines on the
     device (more code; only needed if text must take any size).

## Then (M2.1, after the device results)

- Turn the NYT JSON into a `GridPuzzle` (sizes 4×4 to 7×7; black squares;
  numbers; clues with HTML entities and `<i>` cleaned up). A rebus or any
  square with more than one letter: a clear "can't play this one yet".
- Layout scales the grid to the puzzle size; clues wrap with real font
  metrics and shrink a step if the list is too long.
- Cache: the puzzle JSON (it holds the answers) stays in the plugin's
  private folder, keyed by date; one request per puzzle. Never logged.
- **Today's Mini**: token check → cache or fetch → draw → `createNote`
  (`Note/SupernotePuzzles/Mini - YYYY-MM-DD.note`) → open. An existing note
  for the day is reopened.
- CHECK and REVEAL look the puzzle up in the cache instead of the bundled
  sample.
- Clear messages: no token, token rejected (401/403), offline, Wi-Fi,
  unknown JSON shape.
- Menu: Import NYT token / Forget NYT token / Today's Mini.

## Privacy and the NYT

- The puzzle is fetched with the owner's own subscription, only when asked,
  and kept on the device. Nothing from the NYT goes into the repository or
  the logs; tests use invented puzzles shaped like the JSON.
- The token is read from the shared file once, kept only in the plugin's
  private folder, never logged (not even its length), and can be forgotten
  from the menu.

## Device checklist

`docs/history/M2.0-DEVICE-CHECKLIST.md` once P8 and P9 are built.
