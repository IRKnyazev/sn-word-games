import {describeError} from '../diag/logger';
import {isLogSnapshotName, logDir, logSnapshotFile} from '../sdk/paths';
import {ensurePermission} from '../sdk/permissions';
import {PERMISSION, type Permission} from '../sdk/types';
import type {ProbeContext} from './context';

export interface RunResult {
  ok: boolean;
  summary: string;
}

const WHY: Record<Permission, string> = {
  [PERMISSION.read]:
    'Read the strokes on the puzzle page to recognise your letters.',
  [PERMISSION.write]: 'Write puzzle templates and the diagnostic log file.',
  [PERMISSION.internet]: "Download today's puzzle.",
};

export interface RunOptions {
  /**
   * Log the text the run returns (default true). Off where that text holds
   * something the log must not: a Wordle dialog shows the guesses. Off also
   * keeps a failure's message out of the log (its name only), in case a
   * future error is built from what was read.
   */
  logSummary?: boolean;
  /**
   * Ask for missing permissions (default true). Off for page buttons: the
   * prompt can't show while the note is in front, so the run would hang.
   */
  ask?: boolean;
}

/** Why a page button did nothing after an update reset the permissions. */
export const OPEN_PUZZLES_FIRST =
  'Puzzles needs access again (after an update). Open Puzzles from the toolbar and allow it, then tap the button again.';

/**
 * When the Puzzles view opens: ask for the access the page buttons need,
 * if it's missing (an update resets it), while a prompt can show. Network
 * too: CHECK downloads a puzzle again when an update cleared its copy
 * (M3.3 device log: the re-download failed at once without it).
 */
export async function askFileAccess(ctx: ProbeContext): Promise<void> {
  try {
    if (await ensureLogFile(ctx)) {
      for (const p of [PERMISSION.read, PERMISSION.internet]) {
        await ensurePermission(ctx.sdk, p, WHY[p], ctx.log);
      }
    }
    await ctx.log.flush();
  } catch (e) {
    ctx.log.warn('perm', `asking for file access: ${describeError(e)}`);
  }
}

/**
 * Runs one probe: one at a time, with a log section, the permissions it
 * needs (write is always needed for the log), and a flush at the end.
 */
export async function runProbe(
  ctx: ProbeContext,
  name: string,
  needs: Permission[],
  fn: () => Promise<string>,
  opts: RunOptions = {},
): Promise<RunResult> {
  // Reading ahead of CHECK gives way: it ends after its current read.
  await ctx.state.quiet();
  const token = ctx.state.tryBegin(name, ctx.now());
  if (token === null) {
    return {
      ok: false,
      summary: `Busy with ${ctx.state.busy?.name}. Try again in a moment.`,
    };
  }
  ctx.log.section(name);
  try {
    const ask = opts.ask ?? true;
    if (!(await ensureLogFile(ctx, ask))) {
      return {
        ok: false,
        summary: ask
          ? `Permission refused: ${PERMISSION.write}`
          : OPEN_PUZZLES_FIRST,
      };
    }
    for (const p of needs.filter(n => n !== PERMISSION.write)) {
      if (!(await ensurePermission(ctx.sdk, p, WHY[p], ctx.log, ask))) {
        return {
          ok: false,
          summary: ask ? `Permission refused: ${p}` : OPEN_PUZZLES_FIRST,
        };
      }
    }
    const summary = await fn();
    if (opts.logSummary === false) {
      ctx.log.info(name, 'done (dialog text not logged)');
    } else {
      ctx.log.info(name, 'done', {summary});
    }
    return {ok: true, summary};
  } catch (e) {
    ctx.log.error(
      name,
      opts.logSummary === false
        ? `failed: ${e instanceof Error ? e.name : typeof e}`
        : `failed: ${describeError(e)}`,
    );
    return {ok: false, summary: `Failed: ${describeError(e)}`};
  } finally {
    ctx.state.end(token);
    const flushed = await ctx.log.flush();
    if (!flushed) {
      ctx.log.warn(
        'log',
        'could not write the log file yet; lines kept in memory',
      );
    }
  }
}

export interface LogSnapshot {
  path: string;
  lines: number;
  /** The time on the last line, so the owner can check the copy is whole. */
  lastTime: string | null;
}

/**
 * Writes this session's whole in-memory log to a new file (see
 * logSnapshotFile), so "Write log now" always gives a complete file even if
 * log.txt was deleted or a computer sees a stale copy of it. Earlier
 * snapshots are deleted. Returns what was written, or null.
 */
export async function writeLogSnapshot(
  ctx: ProbeContext,
): Promise<LogSnapshot | null> {
  const root = ctx.files.externalRoot;
  const path = logSnapshotFile(new Date(ctx.now()), root);
  const all = ctx.log.allLines();
  try {
    await ctx.files.mkdir(logDir(root));
    await ctx.files.writeUtf8(path, `${all.join('\n')}\n`);
    await ctx.files.scan?.(path);
  } catch (e) {
    ctx.log.warn('log', `couldn't write ${path}: ${describeError(e)}`);
    return null;
  }
  try {
    const names = (await ctx.files.list?.(logDir(root))) ?? [];
    for (const name of names.filter(isLogSnapshotName)) {
      const old = `${logDir(root)}/${name}`;
      if (old !== path) {
        await ctx.files.remove(old);
        await ctx.files.scan?.(old);
      }
    }
  } catch (e) {
    // Best-effort: an old snapshot left behind is harmless.
    ctx.log.warn('log', `couldn't tidy old log copies: ${describeError(e)}`);
  }
  let lastTime: string | null = null;
  for (let i = all.length - 1; i >= 0 && !lastTime; i--) {
    lastTime = /^\d{4}-\d\d-\d\d (\d\d:\d\d:\d\d)/.exec(all[i])?.[1] ?? null;
  }
  return {path, lines: all.length, lastTime};
}

/**
 * Asks for FILE:WRITE (Document/ is a gated folder) and only then attaches
 * the log file. Until then log lines wait in memory.
 */
export async function ensureLogFile(
  ctx: ProbeContext,
  ask = true,
): Promise<boolean> {
  const granted = await ensurePermission(
    ctx.sdk,
    PERMISSION.write,
    WHY[PERMISSION.write],
    ctx.log,
    ask,
  );
  if (granted && !ctx.log.hasSink()) {
    ctx.log.setSink(ctx.makeLogSink());
  }
  return granted;
}
