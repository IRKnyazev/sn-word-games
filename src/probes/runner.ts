import {describeError} from '../diag/logger';
import {
  MANTA_PAGE,
  probeLayoutForPage,
  probePageIdFromTemplate,
  probePages,
} from '../layout/probe';
import type {Size} from '../layout/geometry';
import type {PageLayout} from '../layout/types';
import {isProbeNotePath, logDir, logSnapshotFile} from '../sdk/paths';
import {ensurePermission} from '../sdk/permissions';
import {describe} from '../sdk/result';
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

/**
 * Writes this session's whole in-memory log to log-latest.txt (replacing
 * it), so "Write log now" always gives a complete file even if log.txt was
 * deleted or a computer sees a stale copy of it. Returns the path, or null.
 */
export async function writeLogSnapshot(
  ctx: ProbeContext,
): Promise<string | null> {
  const path = logSnapshotFile(ctx.files.externalRoot);
  try {
    await ctx.files.mkdir(logDir(ctx.files.externalRoot));
    await ctx.files.writeUtf8(path, `${ctx.log.allLines().join('\n')}\n`);
    await ctx.files.scan?.(path);
    return path;
  } catch (e) {
    ctx.log.warn('log', `couldn't write ${path}: ${describeError(e)}`);
    return null;
  }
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

export interface ProbePage {
  path: string;
  page: number;
  size: Size;
  layout: PageLayout;
}

/** The open probe note page, or a message saying why there isn't one. */
export async function currentProbePage(
  ctx: ProbeContext,
  tag: string,
): Promise<ProbePage | string> {
  const pathRes = await ctx.sdk.getCurrentFilePath();
  const pageRes = await ctx.sdk.getCurrentPageNum();
  ctx.log.info(tag, 'context', {
    path: pathRes.ok ? pathRes.value : describe(pathRes),
    page: pageRes.ok ? pageRes.value : describe(pageRes),
  });
  if (!pathRes.ok || !isProbeNotePath(pathRes.value)) {
    return 'Open a probe note first (Create probe note).';
  }
  if (!pageRes.ok) {
    return `Could not read the page number: ${describe(pageRes)}`;
  }
  const path = pathRes.value;
  const page = pageRes.value;
  const sizeRes = await ctx.sdk.getPageSize(path, page);
  let size: Size = MANTA_PAGE;
  if (sizeRes.ok && sizeRes.value?.width > 0 && sizeRes.value?.height > 0) {
    size = {width: sizeRes.value.width, height: sizeRes.value.height};
  } else {
    ctx.log.warn(tag, `getPageSize ${describe(sizeRes)}; assuming 1920×2560`);
  }
  // Prefer the page's own template name; fall back to the page index.
  const tpl = await ctx.sdk.getNotePageTemplate(path, page);
  const tplName = tpl.ok
    ? (tpl.value as {name?: unknown} | null)?.name
    : undefined;
  const byName = probePageIdFromTemplate(tplName);
  const layout = byName
    ? probePages(size).find(l => l.id === byName) ?? null
    : probeLayoutForPage(page, size);
  if (byName && byName !== probeLayoutForPage(page, size)?.id) {
    ctx.log.warn(
      tag,
      `page ${page + 1} has template ${byName}: pages are out of order`,
    );
  }
  if (!byName) {
    ctx.log.info(
      tag,
      `template name not recognised (${
        tpl.ok ? JSON.stringify(tplName) : describe(tpl)
      }); using page index`,
    );
  }
  if (!layout) {
    return `Page ${page + 1} is not a probe page.`;
  }
  return {path, page, size, layout};
}
