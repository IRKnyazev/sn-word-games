/** The Probes menu: what each button does and the permissions it needs. */
import {checkGame} from '../app/games';
import {startTodaysMinuteCryptic} from '../app/mc';
import {startPuzzle} from '../app/mini';
import {startTodaysMidi, startTodaysMini} from '../app/today';
import {startTodaysWordle} from '../app/wordle';
import {SAMPLE_MINI} from '../puzzles/sample';
import {PERMISSION, type Permission} from '../sdk/types';
import type {ProbeContext} from './context';
import {runEnvProbe} from './env';
import {createProbeNote} from './note';
import {readProbePage} from './p1';
import {armP2, reportP2} from './p2';
import {armP4} from './p4';
import {runNetworkProbe} from './p5';
import {runDownAsRows} from './p7';
import {forgetToken, importToken, probeMiniFeed, probeWordleFeed} from './p8';
import {makeTileTestPage, shadeTileTest} from './p10';
import {probeMinuteCryptic, showHintStyles} from './p11';
import {drawSampleOnDevice} from './p9';
import {
  insertMarks,
  p6Status,
  removeViaBatch,
  removeViaLasso,
  saveNote,
} from './p6';
import {runProbe, type RunResult} from './runner';

export interface MenuAction {
  id: string;
  section: string;
  label: string;
  /** Close the plugin view before running (the page must be visible / like the real flow). */
  closesView?: boolean;
  needs: Permission[];
  run: (ctx: ProbeContext) => Promise<string>;
  /** Log the returned text (default true; see RunOptions). */
  logSummary?: boolean;
}

export function menuActions(sdkVersion: string): MenuAction[] {
  const R = PERMISSION.read;
  return [
    {
      id: 'today',
      section: 'Play',
      label: "Today's Mini",
      needs: [R, PERMISSION.write, PERMISSION.internet],
      run: startTodaysMini,
    },
    {
      id: 'midi',
      section: 'Play',
      label: "Today's Midi",
      needs: [R, PERMISSION.write, PERMISSION.internet],
      run: startTodaysMidi,
    },
    {
      id: 'wordle',
      section: 'Play',
      label: "Today's Wordle",
      needs: [R, PERMISSION.write, PERMISSION.internet],
      run: startTodaysWordle,
    },
    {
      id: 'mc',
      section: 'Play',
      label: "Today's Minute Cryptic",
      needs: [R, PERMISSION.write, PERMISSION.internet],
      run: startTodaysMinuteCryptic,
    },
    {
      id: 'mini',
      section: 'Play',
      label: 'Start sample Mini',
      needs: [R],
      run: ctx => startPuzzle(ctx, SAMPLE_MINI.id),
    },
    {
      id: 'minicheck',
      section: 'Play',
      label: 'CHECK this puzzle',
      closesView: true,
      needs: [R],
      run: checkGame,
      logSummary: false,
    },
    {
      id: 'nytimport',
      section: 'NYT',
      label: 'Import NYT token (nyt-s.txt)',
      needs: [R, PERMISSION.write],
      run: importToken,
    },
    {
      id: 'nytforget',
      section: 'NYT',
      label: 'Forget NYT token',
      needs: [],
      run: forgetToken,
    },
    {
      id: 'p8',
      section: 'P8 NYT feeds',
      label: "Fetch today's Mini (shape only)",
      needs: [PERMISSION.internet],
      run: probeMiniFeed,
    },
    {
      id: 'p11',
      section: 'P11 Minute Cryptic (M-C.0)',
      label: "Fetch today's Minute Cryptic (shape only)",
      needs: [PERMISSION.internet],
      run: ctx => probeMinuteCryptic(ctx),
    },
    {
      id: 'p11hints',
      section: 'P11 Minute Cryptic (M-C.0)',
      label: 'Show hint styles (on the page)',
      closesView: true,
      needs: [],
      run: showHintStyles,
      logSummary: false,
    },
    {
      id: 'p10make',
      section: 'P10 Tiles over ink (M3.0)',
      label: 'Make the tile test page',
      needs: [R, PERMISSION.write],
      run: makeTileTestPage,
    },
    {
      id: 'p10shade',
      section: 'P10 Tiles over ink (M3.0)',
      label: 'Shade the squares',
      closesView: true,
      needs: [R, PERMISSION.write],
      run: shadeTileTest,
    },
    {
      id: 'p8wordle',
      section: 'P8 NYT feeds',
      label: "Fetch today's Wordle (shape only)",
      needs: [PERMISSION.internet],
      run: probeWordleFeed,
    },
    {
      id: 'p9',
      section: 'P9 Draw a page on the device (M2.0)',
      label: 'Draw the sample Mini here',
      needs: [R, PERMISSION.write],
      run: drawSampleOnDevice,
    },
    {
      id: 'p7',
      section: 'P7 Down as rows (experiment)',
      label: 'Read Down answers 3 ways',
      needs: [R],
      run: runDownAsRows,
    },
    {
      id: 'env',
      section: 'Setup',
      label: 'Environment info',
      needs: [R],
      run: ctx => runEnvProbe(ctx, sdkVersion),
    },
    {
      id: 'note',
      section: 'Setup',
      label: 'Create probe note',
      needs: [R],
      run: createProbeNote,
    },
    {
      id: 'p1',
      section: 'P1 Recognition',
      label: 'Read this page',
      needs: [R],
      run: ctx => readProbePage(ctx, 'menu'),
    },
    {
      id: 'p2arm',
      section: 'P2 Coordinates',
      label: 'Arm (10 min)',
      needs: [],
      run: async ctx => armP2(ctx),
    },
    {
      id: 'p2report',
      section: 'P2 Coordinates',
      label: 'Report',
      needs: [R],
      run: reportP2,
    },
    {
      id: 'p4arm',
      section: 'P4 Page buttons',
      label: 'Log taps (10 min)',
      needs: [],
      run: async ctx => armP4(ctx),
    },
    {
      id: 'p5',
      section: 'P5 Network',
      label: "Fetch today's feeds",
      needs: [PERMISSION.internet],
      run: runNetworkProbe,
    },
    {
      id: 'p6insert',
      section: 'P6 Feedback',
      label: 'Insert marks',
      closesView: true,
      needs: [R],
      run: insertMarks,
    },
    {
      id: 'p6lasso',
      section: 'P6 Feedback',
      label: 'Remove via lasso',
      closesView: true,
      needs: [R],
      run: removeViaLasso,
    },
    {
      id: 'p6batch',
      section: 'P6 Feedback',
      label: 'Remove via batch',
      closesView: true,
      needs: [R],
      run: removeViaBatch,
    },
    {
      id: 'p6status',
      section: 'P6 Feedback',
      label: 'Status',
      needs: [R],
      run: p6Status,
    },
    {
      id: 'p6save',
      section: 'P6 Feedback',
      label: 'Save note',
      closesView: true,
      needs: [],
      run: saveNote,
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
  if (action.closesView) {
    await ctx.sdk.closePluginView();
  }
  const result = await runProbe(
    ctx,
    `${action.section}: ${action.label}`,
    action.needs,
    () => action.run(ctx),
    {logSummary: action.logSummary},
  );
  if (action.closesView) {
    await ctx.sdk.showDialog(result.summary, result.ok);
  }
  return result;
}
