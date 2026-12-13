/** The Puzzles menu: what each button does and the permissions it needs. */
import {openPuzzlesFolder} from '../app/folder';
import {startTodaysMinuteCryptic} from '../app/mc';
import {
  startEarlier,
  startTodaysCrossword,
  startTodaysMidi,
  startTodaysMini,
} from '../app/today';
import {forgetToken, importToken} from '../app/token';
import {startEarlierWordle, startTodaysWordle} from '../app/wordle';
import {kindName} from '../nyt/mini';
import {PERMISSION, type Permission} from '../sdk/types';
import type {ProbeContext} from './context';
import {runProbe, type RunResult} from './runner';

export interface MenuAction {
  id: string;
  section: string;
  label: string;
  needs: Permission[];
  run: (ctx: ProbeContext) => Promise<string>;
  /** Log the returned text (default true; see RunOptions). */
  logSummary?: boolean;
}

/**
 * Play and Setup only (owner, 2026-12-08: the P1–P11 test screens and the
 * sample Mini are gone; build 1115: CHECK this puzzle too, the page's own
 * CHECK does it). "Write log now" and "Show log" sit under the list.
 */
export function menuActions(): MenuAction[] {
  const R = PERMISSION.read;
  const play = [R, PERMISSION.write, PERMISSION.internet];
  return [
    {
      id: 'today',
      section: 'Play',
      label: "Today's Mini",
      needs: play,
      run: startTodaysMini,
    },
    {
      id: 'midi',
      section: 'Play',
      label: "Today's Midi",
      needs: play,
      run: startTodaysMidi,
    },
    {
      id: 'crossword',
      section: 'Play',
      label: "Today's Crossword",
      needs: play,
      run: startTodaysCrossword,
    },
    {
      id: 'wordle',
      section: 'Play',
      label: "Today's Wordle",
      needs: play,
      run: startTodaysWordle,
    },
    {
      id: 'mc',
      section: 'Play',
      label: "Today's Minute Cryptic",
      needs: play,
      run: startTodaysMinuteCryptic,
    },
    {
      id: 'folder',
      section: 'Play',
      label: 'Open puzzles folder',
      needs: [R],
      run: openPuzzlesFolder,
    },
    {
      id: 'nytimport',
      section: 'Setup',
      label: 'Import NYT token (nyt-s.txt)',
      needs: [R, PERMISSION.write],
      run: importToken,
    },
    {
      id: 'nytforget',
      section: 'Setup',
      label: 'Forget NYT token',
      needs: [],
      run: forgetToken,
    },
  ];
}

/**
 * The Another day buttons for the date picked on the calendar (owner,
 * 2026-12-13): that day's game, made or reopened like Today's. (Not the
 * Minute Cryptic: its archive needs an account.)
 */
export function earlierActions(date: string): MenuAction[] {
  const play = [PERMISSION.read, PERMISSION.write, PERMISSION.internet];
  const section = 'Another day';
  return [
    ...(['mini', 'midi', 'daily'] as const).map(kind => ({
      id: `earlier-${kind === 'daily' ? 'crossword' : kind}`,
      section,
      label: kindName(kind),
      needs: play,
      run: (ctx: ProbeContext) => startEarlier(ctx, kind, date),
    })),
    {
      id: 'earlier-wordle',
      section,
      label: 'Wordle',
      needs: play,
      run: (ctx: ProbeContext) => startEarlierWordle(ctx, date),
    },
  ];
}

/** Runs a menu action; closes the view first and reports by dialog if asked. */
export async function runAction(
  ctx: ProbeContext,
  action: MenuAction,
): Promise<RunResult> {
  if (ctx.state.isBusy(ctx.now())) {
    return {
      ok: false,
      summary: `Busy with ${ctx.state.busy?.name}. Try again in a moment.`,
    };
  }
  return runProbe(
    ctx,
    `${action.section}: ${action.label}`,
    action.needs,
    () => action.run(ctx),
    {logSummary: action.logSummary},
  );
}
