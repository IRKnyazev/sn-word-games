# Changelog

## v1.0.0 — 2026-12-14

The first public release.

- **Games:** the NYT Mini, Midi and daily Crossword (Sunday's too), Wordle,
  and Minute Cryptic, each drawn as a note page you write on with the pen.
  CHECK reads your handwriting and marks each square; REVEAL shows a
  square, an entry or the whole puzzle; Minute Cryptic has its hints.
- **Another day:** a calendar to play an earlier Mini, Midi, Crossword or
  Wordle.
- Games are saved in `Document/Games/Daily Puzzles/<date>/`. **Open puzzles
  folder** goes there.
- **Write log now** and **Show log**, for bug reports.
- **Removed:** the NYT token import (no game needs a login) and an unneeded
  NYT request header. The plugin sends plain requests only.
- Not yet tried on a device: the daily Crossword, the Another day calendar
  and the darker Midi theme picture.

Earlier builds were private test builds. Their history is in
[docs/DECISIONS.md](docs/DECISIONS.md).
