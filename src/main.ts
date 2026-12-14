/**
 * Plugin start-up: one context for the plugin's lifetime, the toolbar
 * button, and the global motion listener for page buttons.
 */
import {PluginManager} from 'sn-plugin-lib';
import {fileSink} from './diag/fileSink';
import {Logger, describeError} from './diag/logger';
import type {ProbeContext} from './probes/context';
import {openGameReveal, runCheck, runHint} from './app/games';
import {chooseEntry, crosswordTapAt, switchClues} from './app/mini';
import {createReadAhead} from './app/readahead';
import {startupLine} from './probes/env';
import {createMotionHandler} from './probes/p4';
import {askFileAccess, runProbe} from './probes/runner';
import {ProbeState} from './probes/state';
import type {MotionLike} from './probes/tap';
import {deviceFetch, deviceFiles, deviceSdk, iconUri} from './sdk/device';
import {fileKind, logFile} from './sdk/paths';
import {isGranted} from './sdk/permissions';
import {fileStateStore} from './state/store';
import {setRoute} from './ui/route';
import {PERMISSION} from './sdk/types';

export const SDK_VERSION: string = (() => {
  try {
    return require('sn-plugin-lib/package.json').version as string;
  } catch {
    return 'unknown';
  }
})();

let context: ProbeContext | null = null;

export function getContext(): ProbeContext | null {
  return context;
}

export function start(): void {
  PluginManager.init();
  // No log file yet: Document/ is gated by FILE:WRITE. Lines wait in memory.
  const log = new Logger();
  const makeLogSink = () =>
    fileSink(deviceFiles, logFile(deviceFiles.externalRoot));
  const ctx: ProbeContext = {
    sdk: deviceSdk,
    files: deviceFiles,
    log,
    fetch: deviceFetch,
    state: new ProbeState(),
    now: () => Date.now(),
    date: () => new Date(),
    makeLogSink,
    store: fileStateStore(deviceFiles, async () => {
      const r = await deviceSdk.getPluginDirPath();
      return r.ok ? r.value ?? null : null;
    }),
  };
  context = ctx;

  log.section('plugin start');
  // Always printed, even in release builds (they hide __DEV__ logs).
  log.info('start', startupLine(SDK_VERSION));

  try {
    Promise.resolve(
      // In notes and in the document reader (PDF, EPUB…): Play makes the
      // game's own note, so it needn't start from a note (owner, 2026-12-08).
      PluginManager.registerButton(1, ['NOTE', 'DOC'], {
        id: 100,
        name: 'Puzzles',
        icon: iconUri(),
        showType: 1,
      }),
    )
      .then(r => log.info('start', `registerButton → ${String(r)}`))
      .catch(e => log.error('start', `registerButton: ${describeError(e)}`));
  } catch (e) {
    log.error('start', `registerButton: ${describeError(e)}`);
  }
  PluginManager.registerButtonListener({
    onButtonPress: (e: unknown) => {
      // Only the button id and the open file's kind: a document's name is
      // the owner's own.
      const id = (e as {id?: unknown} | null)?.id;
      deviceSdk
        .getCurrentFilePath()
        .then(r =>
          log.info('button', 'press', {
            id: typeof id === 'number' ? id : String(id),
            in: r.ok ? fileKind(r.value) : `unknown (${r.code ?? '-'})`,
          }),
        )
        .catch(() => log.info('button', 'press', {id: String(id)}));
      // The toolbar button always opens the menu, never a stale screen.
      setRoute({screen: 'menu'});
      // The view is opening: ask now for missing file access (an update
      // resets it), so the page buttons work without a prompt.
      askFileAccess(ctx).catch(() => undefined);
    },
  });
  PluginManager.registerPluginLifeListener({
    onMsg: (msg: unknown) => {
      const state = (msg as {state?: number} | null)?.state;
      // 3 = stop, 4 = unmounted: the view was closed (Done, back or gesture).
      if (state === 3 || state === 4) {
        setRoute({screen: 'menu'});
      }
    },
  });

  const onMotion = createMotionHandler(ctx, {
    check: () => runCheck(ctx),
    reveal: () => openGameReveal(ctx),
    hint: zone => runHint(ctx, zone),
    clues: (to, penAt, waited) =>
      runProbe(
        ctx,
        `Midi ${to === 'down' ? 'DOWN' : 'ACROSS'}`,
        [PERMISSION.read],
        () => switchClues(ctx, to, {penAt, waited}),
        {ask: false},
      ),
    // A number or clue on a crossword: outline it (and a number's clues in
    // a popup, not logged).
    select: async (at, penAt) => {
      const t = await crosswordTapAt(ctx, at);
      return t
        ? runProbe(
            ctx,
            'Crossword tap',
            [PERMISSION.read],
            () => chooseEntry(ctx, t, penAt),
            {ask: false, logSummary: false},
          )
        : null;
    },
  });
  // Reads a crossword's finished words while the owner writes the next,
  // so CHECK finds them read (app/readahead). After the taps: a tap claims
  // itself first, and the read gives way to it.
  const readAhead = createReadAhead(ctx);
  PluginManager.registerMotionListener(1, {
    onMsg: (msg: unknown) => {
      try {
        onMotion(msg as MotionLike);
      } catch (e) {
        log.error('motion', describeError(e));
      }
      try {
        readAhead.onMotion(msg as MotionLike);
      } catch (e) {
        log.error('read-ahead', describeError(e));
      }
    },
  });
  // If write permission was already granted earlier, start the log file now
  // (checking only; never prompting at start-up).
  deviceSdk
    .hasPermission(PERMISSION.write)
    .then(r => {
      if (r.ok && isGranted(r.value)) {
        log.setSink(makeLogSink());
      }
      return log.flush();
    })
    .catch(() => undefined);
}
