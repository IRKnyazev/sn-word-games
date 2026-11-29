/**
 * "Today's Mini" (M2.1): get the NYT's current Mini, draw its page on the
 * device, make the note and open it. CHECK and REVEAL then work as for the
 * sample, finding the puzzle through src/puzzles/repository.ts.
 *
 * Never logs clues or answers: only sizes, timings and statuses.
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {miniLayout} from '../layout/mini';
import {buildGridPuzzle, type GridPuzzle} from '../model/grid';
import {fetchMiniFeed} from '../nyt/feed';
import {FeedError, parseMiniFeed} from '../nyt/mini';
import type {ProbeContext} from '../probes/context';
import {
  latestKeptDate,
  loadPuzzle,
  nytId,
  saveFeed,
} from '../puzzles/repository';
import {encodeBase64} from '../render/base64';
import {GlyphLibrary} from '../render/glyphs';
import {contentId10, encodeGreyAsRgbPng} from '../render/png';
import {renderLayout} from '../render/raster';
import {noteDir, templateDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import {puzzleNotePath, resetState} from './mini';

const TAG = 'today';

let glyphs: GlyphLibrary | null = null;

export function feedErrorMessage(e: unknown): string {
  if (e instanceof FeedError) {
    switch (e.problem) {
      case 'rebus':
        return "Today's Mini has a square with more than one letter, which this version can't play yet.";
      case 'size':
        return `Today's Mini has a grid this version can't lay out (${e.message}).`;
      default:
        return "Today's Mini came in a shape this version doesn't know. Please send the log.";
    }
  }
  return "Couldn't read today's Mini. Please send the log.";
}

/** Draws a puzzle's page and saves it as a template. Returns its path. */
async function drawTemplate(
  ctx: ProbeContext,
  puzzle: GridPuzzle,
): Promise<string> {
  const t0 = ctx.now();
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const canvas = renderLayout(miniLayout(puzzle).page, glyphs);
  const t1 = ctx.now();
  ctx.state.heartbeat(t1);
  const png = encodeGreyAsRgbPng(canvas.pixels, canvas.width, canvas.height);
  const t2 = ctx.now();
  ctx.state.heartbeat(t2);
  const root = ctx.files.externalRoot;
  const path = `${templateDir(root)}/mini-${puzzle.id}-${contentId10(png)}.png`;
  await ctx.files.mkdir(templateDir(root));
  if (!(await ctx.files.exists(path))) {
    await ctx.files.writeBase64(path, encodeBase64(png));
  }
  ctx.log.info(TAG, 'page drawn', {
    drawMs: t1 - t0,
    encodeMs: t2 - t1,
    writeMs: ctx.now() - t2,
    pngKB: Math.round(png.length / 1024),
    grid: `${puzzle.width}×${puzzle.height}`,
  });
  return path;
}

/**
 * The current Mini: from the NYT when online (its publication date names
 * it), else the newest one kept.
 */
async function currentMini(ctx: ProbeContext): Promise<GridPuzzle | string> {
  const got = await fetchMiniFeed(ctx);
  if (got.ok) {
    let puzzle: GridPuzzle;
    try {
      puzzle = buildGridPuzzle(parseMiniFeed(got.json));
    } catch (e) {
      ctx.log.warn(
        TAG,
        `feed not playable: ${
          e instanceof FeedError
            ? `${e.problem} (${e.message})`
            : e instanceof Error
            ? e.name
            : 'error'
        }`,
      );
      return feedErrorMessage(e);
    }
    const date = puzzle.id.replace(/^nyt-/, '');
    await saveFeed(ctx, date, got.json);
    ctx.log.info(TAG, `today's Mini is ${puzzle.id}`, {
      grid: `${puzzle.width}×${puzzle.height}`,
      entries: puzzle.entries.length,
      usedToken: got.usedToken,
    });
    return puzzle;
  }
  // Offline (or the NYT refused): the newest Mini kept, if any.
  const latest = await latestKeptDate(ctx);
  const kept = latest ? await loadPuzzle(ctx, nytId(latest)) : null;
  if (kept) {
    ctx.log.info(TAG, `couldn't fetch; using the kept ${kept.id}`);
    return kept;
  }
  return got.message;
}

/** Puzzles → Play → Today's Mini. Returns the text for the dialog. */
export async function startTodaysMini(ctx: ProbeContext): Promise<string> {
  const puzzle = await currentMini(ctx);
  if (typeof puzzle === 'string') {
    return puzzle;
  }
  const root = ctx.files.externalRoot;
  const notePath = puzzleNotePath(puzzle, root);
  await ctx.files.mkdir(noteDir(root));
  if (await ctx.files.exists(notePath)) {
    ctx.log.info(TAG, 'note exists, reopening');
  } else {
    const template = await drawTemplate(ctx, puzzle);
    const created = await ctx.sdk.createNote({
      notePath,
      template,
      mode: 0,
      isPortrait: true,
    });
    ctx.log.info(TAG, `createNote ${describe(created)}`, {notePath});
    if (!created.ok) {
      return created.code === 102
        ? 'Open any note first, then use the Puzzles button from that note.'
        : `Couldn't create the note: ${describe(created)}`;
    }
    await resetState(ctx, puzzle.id, notePath);
  }
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(notePath, 0);
  ctx.log.info(TAG, `openNote ${describe(opened)}`);
  return opened.ok
    ? `${puzzle.title}: write your answers, then tap CHECK.`
    : `Made "${notePath.slice(
        notePath.lastIndexOf('/') + 1,
      )}"; open it from Note/SupernotePuzzles.`;
}
