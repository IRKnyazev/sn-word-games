/**
 * "Open puzzles folder" (owner, 2026-12-10): the file manager at the
 * folder the day's games are saved in, Document/Games/Daily Puzzles.
 */
import type {ProbeContext} from '../probes/context';
import {describe} from '../sdk/result';
import {puzzlesDir} from '../sdk/paths';
import {sayOverNote} from './notes';

const TAG = 'folder';

export async function openPuzzlesFolder(ctx: ProbeContext): Promise<string> {
  const root = ctx.files.externalRoot;
  const daily = puzzlesDir(root);
  // Before any game: the Games folder, if there is one.
  const games = daily.slice(0, daily.lastIndexOf('/'));
  const dir = (await ctx.files.exists(daily))
    ? daily
    : (await ctx.files.exists(games))
    ? games
    : null;
  if (!dir) {
    return 'No puzzles yet: play one, and its folder is made.';
  }
  // As the owner finds it: "Document/Games/Daily Puzzles".
  const shown = dir.slice(root.length + 1);
  // The file manager opens over the note; the view goes first (as for a note).
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openFolder(dir);
  ctx.log.info(TAG, `open ${shown}: ${describe(opened)}`);
  if (!opened.ok) {
    // The view is closed: said over the page.
    return sayOverNote(
      ctx,
      `Couldn't open the folder. In the file manager it's ${shown}.`,
    );
  }
  return '';
}
