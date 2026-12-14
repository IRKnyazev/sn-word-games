# NYT account sync plan (later: after Minute Cryptic)

Goal (owner, 2026-12-07): play on the Manta and have the result saved to
the owner's NYT account, as the web game would, so friends see it (the
Mini and Midi, and Wordle).

Evidence so far: the owner's Burp history of the web Wordle and Mini,
**logged out** (83 requests). It was read for addresses, header names,
field names and shapes only; nothing from it is in the repo. Decisions:
`docs/DECISIONS.md` (2026-12-07).

## What the capture shows

- **Logged out, nothing is submitted.** Progress stays in the browser's
  storage (key `games-state-<game>-collection/ANON`). The only POSTs are
  analytics (`/statsig/rgstr`, `eg.nytimes.com/api/v1/events`). No login
  cookie was sent: only browser and analytics ones.
- **Logged in, the games save to NYT's game-state service** ("moogle", at
  `https://www.nytimes.com`), per the captured game code:
  - `POST /svc/games/state`: the body names its `game`. Headers
    `x-games-client-time` (ISO time), `x-games-save-trigger`,
    `x-games-user-type`. The answer must carry a `version`; it may carry
    the player's stats and badges.
  - `GET /svc/games/state/<game>/latests?puzzle_ids=<id,id…>`: `states`
    (`puzzle_id`, `game_data`, `timestamp`, `schema_version`), `user_id`,
    `player.stats.<game>`, badges. 403 when not logged in.
  - `GET /svc/games/settings/<game>`: `user_id`, `settings`, `timestamp`,
    `schema_version`; error "forbidden" when not logged in.
- **Game names:** `crossword_mini`, `crossword_midi`, `crossword_daily`,
  `crossword_bonus`, `crossword_promo` (others `crossword_undated`).
  Wordle's isn't in the captured code.
- **A crossword counts as solved** when no square is blank or wrong (or it
  is marked solved). Its first solve time is kept (`firstSolveDate`,
  `firsts.solved`); a reset timer cancels it.
- **Today's puzzle numbers, no login:** `GET
  /svc/crosswords/v3/games-hub-puzzles.json` lists today's `puzzle_id` and
  `print_date` for the Mini, Midi, Daily, Bonus and others.

## What it doesn't show

- **The save's body:** each game's `game_data` fields, `schema_version`,
  and the save-trigger and user-type values. The scripts that build it were
  in the browser's cache (Burp has no body for 6 scripts), and a
  logged-out game never sends one.
- **How friends' results are shown** (leaderboards) and what they read.

## Before any of it

1. **The owner changes the cookie rule.** Today the NYT-S cookie is never
   sent, because React Native's HTTP client follows redirects and would
   re-send a Cookie header to wherever it is sent. Saving needs the cookie,
   so first: a way to send it only to `www.nytimes.com`, over https, that
   can't follow a redirect elsewhere.
2. **Learn the save's body without sharing a cookie.** A probe reads back
   (`latests`) the state of a puzzle the owner solved on the web, and logs
   its shape only. Or the owner captures one logged-in save, with the
   Cookie header's value deleted before sharing it.
3. **Agree what a save says.** It is the plugin's word that the owner
   solved it: the solve time (from opening the note to a solved CHECK?),
   and whether reveals and checks are reported as the web game does (they
   cost the gold star and streak there).

## Steps (each a device test)

- **S.0:** the cookie sending and the read-back probe (shape only).
- **S.1:** save a solved Mini or Midi after CHECK; the owner checks the
  NYT app and a friend's view.
- **S.2:** Wordle.
