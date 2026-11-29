/**
 * Which game a note is, so the printed CHECK and REVEAL buttons (the same
 * spots on every game page) and the menu's CHECK reach the right one.
 */
import type {ProbeContext} from '../probes/context';
import {runProbe, type RunResult} from '../probes/runner';
import {PERMISSION} from '../sdk/types';
import {checkPuzzle, isPuzzleNotePath, openReveal} from './mini';
import {checkWordle, isWordleNotePath, openWordleReveal} from './wordle';

export type Game = 'mini' | 'wordle';

export function gameOf(path: string | null | undefined): Game | null {
  return isWordleNotePath(path)
    ? 'wordle'
    : isPuzzleNotePath(path)
    ? 'mini'
    : null;
}

export function isGameNotePath(path: string | null | undefined): boolean {
  return gameOf(path) !== null;
}

async function currentGame(ctx: ProbeContext): Promise<Game | null> {
  const path = await ctx.sdk.getCurrentFilePath();
  return path.ok ? gameOf(path.value) : null;
}

/** CHECK on whichever game is open (the Mini's message if none is). */
export async function checkGame(ctx: ProbeContext): Promise<string> {
  return (await currentGame(ctx)) === 'wordle'
    ? checkWordle(ctx)
    : checkPuzzle(ctx);
}

/** The printed CHECK button. A Wordle dialog shows the guesses: not logged. */
export async function runCheck(ctx: ProbeContext): Promise<RunResult> {
  return (await currentGame(ctx)) === 'wordle'
    ? runProbe(ctx, 'Wordle CHECK', [PERMISSION.read], () => checkWordle(ctx), {
        logSummary: false,
      })
    : runProbe(ctx, 'Mini CHECK', [PERMISSION.read], () => checkPuzzle(ctx));
}

/** The printed REVEAL button. */
export async function openGameReveal(ctx: ProbeContext): Promise<void> {
  return (await currentGame(ctx)) === 'wordle'
    ? openWordleReveal(ctx)
    : openReveal(ctx);
}
