/**
 * P10 (M3.0): does a grey tile hide ink written before it?
 *
 * Wordle feedback is grey squares (owner's choice, 2026-11-29): dark grey
 * for the right letter in the right spot, light grey for the right letter
 * in another spot. "Make the tile test page" opens a note with four
 * squares; the owner writes a letter in each; "Shade the squares" inserts
 * four picture elements: solid light and dark tiles, and see-through ones
 * (black with transparency, the same greys on white). The owner reports
 * which letters stay readable. Never touches ink.
 */
import {TILE_TEST} from '../assets/templates.generated';
import {TILE_KINDS, tileTestLayout} from '../layout/tiletest';
import {noteDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import {ELEMENT_TYPE, type ElementLike} from '../sdk/types';
import type {ProbeContext} from './context';
import {ensurePng} from './note';

const TAG = 'P10';

export function tileTestNotePath(root: string): string {
  return `${noteDir(root)}/Tile test.note`;
}

export async function makeTileTestPage(ctx: ProbeContext): Promise<string> {
  const root = ctx.files.externalRoot;
  const notePath = tileTestNotePath(root);
  if (await ctx.files.exists(notePath)) {
    ctx.log.info(TAG, 'tile test note exists, reopening');
  } else {
    const template = await ensurePng(ctx, TILE_TEST.page);
    await ctx.files.mkdir(noteDir(root));
    const created = await ctx.sdk.createNote({
      notePath,
      template,
      mode: 0,
      isPortrait: true,
    });
    ctx.log.info(TAG, `createNote ${describe(created)}`);
    if (!created.ok) {
      return created.code === 102
        ? 'Open any note first, then run P10 from that note.'
        : `Couldn't create the note: ${describe(created)}`;
    }
  }
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(notePath, 0);
  ctx.log.info(TAG, `openNote ${describe(opened)}`);
  return 'Write one big letter in each square, then Puzzles → P10 → Shade the squares.';
}

export async function shadeTileTest(ctx: ProbeContext): Promise<string> {
  const root = ctx.files.externalRoot;
  const path = await ctx.sdk.getCurrentFilePath();
  const page = await ctx.sdk.getCurrentPageNum();
  if (!path.ok || path.value !== tileTestNotePath(root) || !page.ok) {
    return 'Open the "Tile test" note first (P10 → Make the tile test page).';
  }
  const {inner} = tileTestLayout();
  const created: ElementLike[] = [];
  try {
    for (const kind of TILE_KINDS) {
      const png = await ensurePng(ctx, TILE_TEST.tiles[kind]);
      const el = await ctx.sdk.createPictureElement(
        png,
        inner[kind],
        page.value,
      );
      ctx.log.info(TAG, `${kind}: createPictureElement ${describe(el)}`);
      if (el.ok) {
        created.push(el.value);
      }
    }
    if (created.length === 0) {
      return "Couldn't make any tiles.";
    }
    const res = await ctx.sdk.insertPageElements(created, page.value);
    ctx.log.info(TAG, `insertPageElements(${created.length}) ${describe(res)}`);
    const after = await ctx.sdk.getElements(page.value, path.value);
    if (after.ok) {
      try {
        const pictures = after.value.filter(
          e => e.type === ELEMENT_TYPE.picture,
        );
        const strokes = after.value.filter(e => e.type === ELEMENT_TYPE.stroke);
        ctx.log.info(TAG, 'page after shading', {
          pictures: pictures.length,
          // Which path the note reports for our tiles (Wordle finds its
          // tiles by this; M3.1 review).
          paths: pictures.map(p => p.picture?.picturePath ?? '(none)'),
          rects: pictures.map(p => p.picture?.rect ?? null),
          strokes: strokes.length,
          order: after.value
            .map(e =>
              e.type === ELEMENT_TYPE.picture
                ? 'P'
                : e.type === ELEMENT_TYPE.stroke
                ? 's'
                : 'o',
            )
            .join(''),
        });
      } finally {
        ctx.sdk.recycle(after.value);
      }
    }
    return res.ok
      ? 'Shaded. Which letters can you still read: solid light, solid dark, see-through light, see-through dark? Then write another letter on top of each tile and tell me how that looks.'
      : `Couldn't insert the tiles: ${describe(res)}`;
  } finally {
    ctx.sdk.recycle(created);
  }
}
