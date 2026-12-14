/**
 * Which game a note is, so the printed CHECK and REVEAL buttons (the same
 * spots on every game page) reach the right one.
 */
import type {ProbeContext} from '../probes/context';
import {runProbe, type RunResult} from '../probes/runner';
import {gameNoteOf} from '../sdk/paths';
import {PERMISSION} from '../sdk/types';
import {checkMc, hintMc, isMcNotePath, mcTemplateInfo, revealMc} from './mc';
import {sayOverNote} from './notes';
import {
  checkPuzzle,
  isPuzzleNotePath,
  openReveal,
  puzzleIdFromTemplate,
} from './mini';
import {
  checkWordle,
  isWordleNotePath,
  wordleDateFromTemplate,
  wordleHardMode,
} from './wordle';

export type Game = 'mini' | 'wordle' | 'mc';

export function gameOf(path: string | null | undefined): Game | null {
  return isWordleNotePath(path)
    ? 'wordle'
    : isMcNotePath(path)
    ? 'mc'
    : isPuzzleNotePath(path)
    ? 'mini'
    : null;
}

export function isGameNotePath(path: string | null | undefined): boolean {
  return gameOf(path) !== null;
}

/** The game a page template belongs to ("user_wordle-…", "user_mini-…", "user_mc1-…"). */
export function gameOfTemplate(name: unknown): Game | null {
  return wordleDateFromTemplate(name) !== null
    ? 'wordle'
    : puzzleIdFromTemplate(name) !== null
    ? 'mini'
    : mcTemplateInfo(name) !== null
    ? 'mc'
    : null;
}

/**
 * Is the open page of a game note the game's own page? A page added to the
 * note (scratch work) has another template; there the printed buttons'
 * spots are just page. Unknown (template not readable): yes, by the name.
 */
export async function onGamePage(
  ctx: ProbeContext,
  path: string,
): Promise<boolean> {
  const page = await ctx.sdk.getCurrentPageNum();
  if (!page.ok) {
    return true;
  }
  const tpl = await ctx.sdk.getNotePageTemplate(path, page.value);
  const name = tpl.ok ? (tpl.value as {name?: unknown} | null)?.name : null;
  return typeof name !== 'string' || gameOfTemplate(name) !== null;
}

/**
 * The open page's game: by its template first (as each game finds its page),
 * then by the note's name. So a Wordle page in a note named like a Mini
 * still gets Wordle's CHECK, whose log holds counts only.
 */
async function currentGame(ctx: ProbeContext): Promise<Game | null> {
  const path = await ctx.sdk.getCurrentFilePath();
  if (!path.ok) {
    return null;
  }
  const page = await ctx.sdk.getCurrentPageNum();
  if (page.ok) {
    const tpl = await ctx.sdk.getNotePageTemplate(path.value, page.value);
    const byTemplate = tpl.ok
      ? gameOfTemplate((tpl.value as {name?: unknown} | null)?.name)
      : null;
    if (byTemplate) {
      return byTemplate;
    }
  }
  return gameOf(path.value);
}

/** A Midi's note (its tabs switch the clue list). */
export function isMidiNotePath(path: string): boolean {
  return gameNoteOf(path)?.game === 'Midi';
}

/** Which crossword is open, by its note's name (for the log). */
async function crosswordOpen(
  ctx: ProbeContext,
): Promise<'Mini' | 'Midi' | 'Crossword'> {
  const path = await ctx.sdk.getCurrentFilePath();
  const game = path.ok ? gameNoteOf(path.value)?.game : null;
  return game === 'Midi' || game === 'Crossword' ? game : 'Mini';
}

/**
 * The printed CHECK button. A Wordle or Minute Cryptic dialog shows what was
 * read (and Minute Cryptic's the hints used): not logged.
 */
export async function runCheck(ctx: ProbeContext): Promise<RunResult> {
  const game = await currentGame(ctx);
  return game === 'wordle'
    ? runProbe(ctx, 'Wordle CHECK', [PERMISSION.read], () => checkWordle(ctx), {
        logSummary: false,
        ask: false,
      })
    : game === 'mc'
    ? runProbe(
        ctx,
        'Minute Cryptic CHECK',
        [PERMISSION.read],
        () => checkMc(ctx),
        {logSummary: false, ask: false},
      )
    : runProbe(
        ctx,
        `${await crosswordOpen(ctx)} CHECK`,
        [PERMISSION.read],
        () => checkPuzzle(ctx),
        {ask: false},
      );
}

/**
 * The printed REVEAL button. Minute Cryptic's runs on the page (a question,
 * then the letter printed), busy like CHECK, its dialog not logged. On a
 * Wordle the spot is HARD MODE.
 */
export async function openGameReveal(ctx: ProbeContext): Promise<void> {
  const game = await currentGame(ctx);
  if (game === 'mc') {
    const r = await runProbe(
      ctx,
      'Minute Cryptic REVEAL',
      [PERMISSION.read],
      () => revealMc(ctx),
      {logSummary: false, ask: false},
    );
    // Quiet when it worked or the owner closed the question.
    if (!r.ok || r.summary) {
      await sayOverNote(ctx, r.summary, r.ok);
    }
    return;
  }
  if (game === 'wordle') {
    // HARD MODE where REVEAL was (Wordle has no REVEAL now).
    const r = await runProbe(
      ctx,
      'Wordle HARD MODE',
      [PERMISSION.read],
      () => wordleHardMode(ctx),
      {ask: false},
    );
    // Quiet when hard mode went off: the page shows it.
    if (!r.ok || r.summary) {
      await sayOverNote(ctx, r.summary, r.ok);
    }
    return;
  }
  return openReveal(ctx);
}

/**
 * A printed hint button or HINT (Minute Cryptic; `zone` says which). The
 * hint is never logged.
 */
export async function runHint(
  ctx: ProbeContext,
  zone: string = 'HINT',
): Promise<RunResult> {
  return runProbe(
    ctx,
    'Minute Cryptic HINT',
    [PERMISSION.read],
    () => hintMc(ctx, zone),
    {logSummary: false, ask: false},
  );
}
