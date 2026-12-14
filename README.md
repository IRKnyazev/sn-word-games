# Supernote Puzzles

[![CI](https://github.com/IRKnyazev/sn-word-games/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/IRKnyazev/sn-word-games/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/IRKnyazev/sn-word-games)](https://github.com/IRKnyazev/sn-word-games/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

An unofficial plugin for the **Supernote Manta** that lets you play daily word
puzzles with the pen, on a real note page:

| Game | What you get |
| --- | --- |
| **NYT Mini** | Today's (or any day's) 5×5 Mini on one page, with the clues under the grid. |
| **NYT Midi** | The Midi on one page; ACROSS / DOWN tabs show the clues, and the theme picture if the day has one. |
| **NYT Crossword** | The daily crossword (Sunday's too): the grid on the first page, the clues on the next one or two. |
| **Wordle** | Six rows to write in. CHECK scores a row at a time, with a keyboard of used letters and an optional HARD MODE. |
| **Minute Cryptic** | Today's cryptic clue, with the hints, CHECK and a letter-by-letter REVEAL. |

The puzzle is drawn on the device as the page's background. You write the
letters with the Supernote's normal pen, then tap **CHECK** printed on the
page. The plugin reads your handwriting with the Supernote's own (on-device)
recognition, compares it with the answer and marks each square right or
wrong. **REVEAL** fills in a square, an entry or the whole puzzle in grey.

<p align="center">
  <img src="docs/images/sample-mini.png" width="360" alt="A sample Mini page as the plugin draws it: a 5×5 grid, the Across and Down clues with a box to tick by each, and REVEAL and CHECK buttons at the bottom">
  <br><sub>The built-in sample puzzle (original clues, not NYT content), as drawn on a Manta page.</sub>
</p>

> **Not affiliated with The New York Times or Minute Cryptic.** See
> [Disclaimer](#disclaimer).

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [How to play](#how-to-play)
- [Where things are saved](#where-things-are-saved)
- [Known limitations](#known-limitations)
- [Reporting a problem](#reporting-a-problem)
- [Privacy](#privacy)
- [Disclaimer](#disclaimer)
- [Building from source](#building-from-source)
- [Building your own Supernote plugin?](#building-your-own-supernote-plugin)
- [Project status](#project-status)
- [License and credits](#license-and-credits)

## Requirements

- A **Supernote Manta** on firmware **Chauvet 3.30.45 or later** (built and
  tested on 3.31.45). The pages are drawn for the Manta's screen. Other
  models are untested and the pages probably won't fit them.
- **Wi-Fi** when you start a puzzle (the puzzle is downloaded then).

## Install

1. Download **`SupernotePuzzles.snplg`** from the
   [latest release](https://github.com/IRKnyazev/sn-word-games/releases/latest).
2. Copy it to your Supernote, for example into the `MyStyle` folder (over
   USB, or with Supernote Partner, Browse & Access or Supernote Cloud).
3. On the Supernote: **Settings → Apps → Plugins → Add Plugin**, and choose
   the file.
4. Open any note. Tap **Puzzles** in the toolbar's plugins, and allow file
   and network access when you're asked.

To **update**, do the same with the newer file, using **Add Plugin** again
(not Reinstall, which uses the old copy). "The plugin version is too low"
means the file isn't newer than the one installed.

## How to play

1. Open a note (or a PDF or EPUB) and tap **Puzzles**.
2. Under **Play**, tap **Today's Mini**, **Midi**, **Crossword**, **Wordle**
   or **Minute Cryptic**. The plugin downloads the puzzle, draws the page and
   opens it as a note.
   - **Another day:** tap the date to pick a day on a calendar, then tap
     Mini, Midi, Crossword or Wordle to play that day's puzzle. (Minute
     Cryptic is today's only.)
   - If you already started that day's puzzle, the same note opens again.
3. Write **one capital letter per square** with the pen.
4. Tap **CHECK** on the page. A dialog shows what was read. Use *Check it*
   to go ahead, or *Fix it* to rewrite something first. Wrong squares are
   marked. When everything is right, the answer is printed on the page.

Game by game:

- **Mini, Midi and Crossword:** tap a square's number to see its clues. The
  entry is outlined until it's right. On the Midi, **ACROSS** and **DOWN**
  switch the clue list. Tick a clue's box with the pen to cross it out
  (Mini and Midi). **REVEAL** asks whether to show a square, an entry or
  the whole puzzle.
- **Crossword:** the grid is on page 1 and the clues are on the following
  page(s). Turn the page to read them, and come back to the grid to CHECK.
- **Wordle:** write a guess in the next empty row and tap **CHECK**. Each
  CHECK scores one row. A guess must be in the NYT's word list. **HARD MODE**
  can be turned on before your first guess.
- **Minute Cryptic:** write the answer and tap **CHECK**. The hint buttons
  show the hints one at a time. **REVEAL** shows the answer letter by
  letter.

The NYT puts out each day's crosswords at 10 p.m. New York time the evening
before (6 p.m. for Sunday's). If today's isn't out yet where you are, the
plugin says when it will be and offers the newest one instead.

## Where things are saved

| Folder on the Supernote | What's in it |
| --- | --- |
| `Document/Games/Daily Puzzles/<date>/` | Your games: `Mini.note`, `Midi.note`, `Crossword.note`, `Wordle.note`, `Minute Cryptic.note`. **Open puzzles folder** in the menu goes there. |
| `MyStyle/SupernotePuzzles/` | The page pictures the notes are drawn on. |
| `Document/SupernotePuzzles/` | The log (`log.txt`, and `log-session-….txt` from **Write log now**). |

To uninstall, remove the plugin in Settings → Apps → Plugins. You can then
delete those folders.

## Known limitations

- **Undo stops at a CHECK.** Once the plugin has written to the page (a
  CHECK, a reveal, tidying a pen tap on a printed button), Undo can't reach
  strokes from before that. Erase them instead. The note app gives plugins
  no way around this.
- **Handwriting:** write clear capitals, one per square. A wrong character
  that isn't a letter (such as a digit) is marked wrong, but the dialog may
  show it as the letter it was read as (a 7 as "T").
- **Squares with more than one letter** (rebus squares, on some Thursdays)
  aren't supported. That puzzle is refused.
- **Crossword clue pages:** ticks there stay as ink. They aren't greyed out
  like on the Mini and Midi.
- **Minute Cryptic** has today's puzzle only. Its archive needs an account.
- **Speed:** a CHECK takes a few seconds on the Mini and about 20 s on the
  Midi. A Sunday crossword takes longer.
- **After a plugin update** the plugin's private copy of each puzzle is
  gone. It downloads it again the next time you CHECK, so you need Wi-Fi
  then.
- **Not yet tried on a device** in v1.0.0: the daily **Crossword** (and
  Sunday's), the **Another day** calendar, and the darker Midi theme
  picture. These pass every automated test, but a real Manta may still
  surprise them. Please [report what you find](#reporting-a-problem).
- The puzzles come from the publishers' public web feeds. If they change or
  close a feed, that game stops working until the plugin is updated.

## Reporting a problem

Please [open an issue](https://github.com/IRKnyazev/sn-word-games/issues/new/choose).
**Attach the plugin's `log.txt`**: without it, a problem on someone else's
Supernote is almost impossible to find. To get it:

1. Make the problem happen, then open **Puzzles** and tap **Write log now**
   (at the bottom of the menu). The menu shows where the files are.
2. Copy **`Document/SupernotePuzzles/log.txt`** to your computer (over USB,
   or with Supernote Partner, Browse & Access or Supernote Cloud). If **Write
   log now** also made a `log-session-<date>-<time>.txt`, attach that too.
3. Drag the file(s) into the issue. Also say which game, what you did, what
   you expected and what happened. Include a photo of the page if it looks
   wrong, and the plugin's version (the first lines of the menu show it).

If **Write log now** says it couldn't write the file, tap **Show log** and
take a photo of the screen instead.

**Read the log before you post it: an issue is public.** The log holds times,
dates, which game you played, and the letters the plugin read from your
handwriting (your guesses, which can spoil that day's puzzle for others). It
never holds puzzle answers, clue text, the names of your other notes or
documents, or anything about an account. See [Privacy](#privacy).

## Privacy

- **No account, no login, no tracking.** The plugin sends nothing about you
  anywhere. It only downloads puzzles, with plain requests to
  `www.nytimes.com` (crosswords, Wordle and Wordle's word list),
  `static01.nyt.com` (a Midi's theme picture) and `www.minutecryptic.com`
  (today's clue, by your time zone).
- **The log stays on your Supernote** unless you share it yourself. It
  records what the plugin did (times, puzzle dates, network statuses and
  sizes, how long things took, and what it read from your handwriting). By
  design it never records puzzle answers, clue or hint text, document or
  note names, or the content of anything you didn't write on a puzzle page.
  Automated tests enforce this.
- **Your handwriting is read on the device** by the Supernote's own
  recognition. It never leaves the device.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Disclaimer

This is an independent, unofficial fan project. It is **not affiliated
with, endorsed by or connected to The New York Times Company, Minute
Cryptic or Ratta (Supernote)**. *The New York Times*, *NYT Games*, *Wordle*,
*The Mini* and *The Midi* are trademarks of The New York Times Company.
*Minute Cryptic* belongs to its owners.

The puzzles are © their publishers. **No puzzle content is stored in or
shared from this repository.** The plugin downloads each puzzle from the
publisher's own web feed onto your Supernote, for your personal play, the
same way the puzzles load in a web browser. If you enjoy the NYT's
crosswords, please support the people who make them with a
[NYT Games subscription](https://www.nytimes.com/subscription/games), and
support [Minute Cryptic](https://www.minutecryptic.com/) too.

The software is provided as is, without warranty (see [LICENSE](LICENSE)).
It writes notes and pictures to your Supernote's storage. Back up anything
you care about.

## Building from source

You need Node.js 22 (18 or later works) and npm.

```bash
npm ci
```

```bash
npm run check
```

`npm run check` runs ESLint, TypeScript and the Jest tests (about 1,200,
all on invented puzzles). After changing anything in `src/layout/` or
`src/render/`, regenerate the embedded pictures (CI fails if they're out of
date):

```bash
npm run render-templates
```

Building the `.snplg` needs the Android SDK and JDK 17 (for the
react-native-fs native module):

```bash
npm run build
```

GitHub Actions builds the `.snplg` on every push and keeps it as a run
artifact. A `v*` tag that matches `package.json`'s version publishes a GitHub
Release with the `.snplg` attached. `versionCode` is `1000 + the CI run
number`, so every build installs as an update.

### Code layout

| Path | What's there |
| --- | --- |
| `src/main.ts`, `index.js` | Entry: the toolbar button, page-button taps, logging. |
| `src/app/` | The games' flows: starting a puzzle, CHECK, REVEAL, HINT. |
| `src/nyt/`, `src/mc/` | Fetching and parsing the NYT and Minute Cryptic feeds. |
| `src/layout/`, `src/render/` | Page layouts and a pure TypeScript renderer and PNG encoder (pages are drawn on the device). |
| `src/ink/`, `src/recognise/` | Reading the pen strokes in each square. |
| `src/games/`, `src/model/` | Judging answers; the puzzle model. |
| `src/sdk/` | The only code that talks to `sn-plugin-lib` and the file system. Everything else uses the interfaces in `src/sdk/types.ts`, so it can be unit-tested. |
| `src/ui/` | The Puzzles menu, the calendar and the REVEAL screen. |
| `scripts/` | Development-time generators: the glyph atlas (Libre Franklin) and the embedded pictures. |
| `__tests__/` | Jest tests. Puzzle data in tests is invented. |
| `docs/` | Design, decisions log, SDK notes, the on-device test plan and the plugin guide. `docs/history/` holds the per-milestone plans and device checklists. |

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Building your own Supernote plugin?

Start with **[docs/SUPERNOTE-PLUGIN-GUIDE.md](docs/SUPERNOTE-PLUGIN-GUIDE.md)**.
It covers what we learnt on a real Manta, and where the SDK's docs are vague
or wrong:

- coordinates and page buttons;
- reading ink and handwriting recognition;
- writing to the page and what the screen redraws;
- permissions, network, speed and error codes.

[docs/SDK-NOTES.md](docs/SDK-NOTES.md) has the measured facts, and
[docs/DECISIONS.md](docs/DECISIONS.md) has the why behind every choice.

## Project status

**Finished (v1.0.0).** This started as one person's project to play the
daily puzzles on their own Manta, and it now does what it set out to do. It
was built with heavy use of an AI coding assistant (Claude Code), with every
change checked by the automated tests and, up to v1.0.0, by hand on the
device. Bug reports with a log are welcome, but there's no promise of
fixes or new features. Forks are welcome too.

## License and credits

- Code: [MIT](LICENSE).
- The pages are drawn with **Libre Franklin** (SIL Open Font License 1.1;
  see [`scripts/fonts/OFL.txt`](scripts/fonts/OFL.txt)). The glyph pictures
  in `src/assets/glyphs.generated.ts` are rendered from it.
- Built on Ratta's [`sn-plugin-lib`](https://www.npmjs.com/package/sn-plugin-lib),
  React Native and react-native-fs.
- Thanks to the authors of the open-source Supernote plugins surveyed in
  [docs/PLUGIN-SURVEY.md](docs/PLUGIN-SURVEY.md).
