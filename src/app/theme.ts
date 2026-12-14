/**
 * A crossword's theme picture (owner, build 1115: the 11 Dec Midi's
 * "handbags"): the NYT lays a picture over the grid from the start. It is
 * downloaded once into the plugin's picture folder and placed over the grid
 * of a note just made, square on square. Pictures keep their transparency,
 * and ink draws above them. It goes in twice, one over the other (owner,
 * build 1117: "a little too transparent": the NYT's bags are 45% opaque,
 * light grey on e-ink; two layers make them 70%, and the grid lines still
 * show through). No CHECK or REVEAL write takes it for one of
 * its own marks (those are found by their exact rects), so it stays.
 *
 * Best-effort: without it the puzzle is the same. The log never holds the
 * picture's address.
 */
import {miniLayout, themeRect} from '../layout/mini';
import type {GridPuzzle} from '../model/grid';
import type {ProbeContext} from '../probes/context';
import {contentId10} from '../render/png';
import {templateDir} from '../sdk/paths';
import {waitForNote} from './notes';

const TAG = 'theme';

export const THEME_TIMEOUT_MS = 15_000;
/** A picture larger than this isn't taken. */
const MAX_BYTES = 8 * 1024 * 1024;

/** Copies of the picture laid one over the other (see above). */
export const THEME_LAYERS = 2;

export type ThemeOutcome = 'none' | 'placed' | 'failed';

/** The picture's file: named by its address alone (shared storage). */
export function themeFile(root: string, uri: string): string {
  // ASCII only (the address was checked).
  const bytes = Uint8Array.from(uri, ch => ch.charCodeAt(0));
  return `${templateDir(root)}/theme-${contentId10(bytes)}.png`;
}

/** Places the theme picture on the grid page of `notePath`, once it is open. */
export async function placeThemePicture(
  ctx: ProbeContext,
  p: GridPuzzle,
  notePath: string,
  page = 0,
): Promise<ThemeOutcome> {
  const o = p.overlay;
  if (!o) {
    return 'none';
  }
  const rect = themeRect(miniLayout(p), p);
  const files = ctx.files;
  if (!rect || !files.download) {
    ctx.log.warn(TAG, 'theme picture: no place for it, or no way to fetch it');
    return 'failed';
  }
  const t0 = ctx.now();
  const root = files.externalRoot;
  const path = themeFile(root, o.uri);
  try {
    if (!(await files.exists(path))) {
      await files.mkdir(templateDir(root));
      const part = `${path}.part`;
      const got = await files.download(o.uri, part, THEME_TIMEOUT_MS);
      if (got.status !== 200 || got.bytes < 64 || got.bytes > MAX_BYTES) {
        await files.remove(part);
        ctx.log.warn(TAG, 'theme picture: not downloaded', {
          status: got.status,
          kb: Math.round(got.bytes / 1024),
        });
        return 'failed';
      }
      await files.move(part, path);
    }
  } catch (e) {
    ctx.log.warn(
      TAG,
      `theme picture: ${e instanceof Error ? e.name : 'error'}`,
    );
    return 'failed';
  }
  if (!(await waitForNote(ctx, notePath, 'theme picture'))) {
    return 'failed';
  }
  const layers = [];
  for (let i = 0; i < THEME_LAYERS; i++) {
    const el = await ctx.sdk.createPictureElement(path, rect, 0);
    if (!el.ok) {
      // The code only: a message could name the file.
      ctx.log.warn(
        TAG,
        `theme picture: createPictureElement (${el.code ?? '-'})`,
      );
      return 'failed';
    }
    layers.push(el.value);
  }
  const put = await ctx.sdk.insertPageElements(layers, page);
  ctx.log.info(TAG, 'theme picture', {
    placed: put.ok,
    layers: layers.length,
    ...(put.ok ? {} : {code: put.code ?? '-'}),
    ms: ctx.now() - t0,
  });
  return put.ok ? 'placed' : 'failed';
}
