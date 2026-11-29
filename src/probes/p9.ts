/**
 * P9 (M2.0): draws the sample Mini on the device with the TypeScript
 * renderer (no resvg), saves it as a template and opens a new note on it,
 * so the owner can compare it with the M1 page drawn at development time.
 * Logs how long each step takes on the Manta.
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {miniLayout} from '../layout/mini';
import {SAMPLE_MINI} from '../puzzles/sample';
import {encodeBase64} from '../render/base64';
import {GlyphLibrary} from '../render/glyphs';
import {contentId, encodeGreyAsRgbPng} from '../render/png';
import {renderLayout} from '../render/raster';
import {noteDir, templateDir} from '../sdk/paths';
import {describe} from '../sdk/result';
import type {ProbeContext} from './context';

const TAG = 'P9';

const pad = (n: number) => String(n).padStart(2, '0');

export async function drawSampleOnDevice(ctx: ProbeContext): Promise<string> {
  const d = ctx.date();
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(
    d.getDate(),
  )}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  const t0 = ctx.now();
  const glyphs = new GlyphLibrary(GLYPH_SETS);
  const canvas = renderLayout(miniLayout(SAMPLE_MINI).page, glyphs);
  const t1 = ctx.now();
  ctx.state.heartbeat(t1);
  const png = encodeGreyAsRgbPng(canvas.pixels, canvas.width, canvas.height);
  const t2 = ctx.now();
  ctx.state.heartbeat(t2);
  const base64 = encodeBase64(png);
  const t3 = ctx.now();
  const root = ctx.files.externalRoot;
  // Named by content, so running P9 again reuses the same template file.
  const template = `${templateDir(root)}/render-test-${contentId(png)}.png`;
  await ctx.files.mkdir(templateDir(root));
  if (!(await ctx.files.exists(template))) {
    await ctx.files.writeBase64(template, base64);
  }
  const t4 = ctx.now();
  const timings = {
    drawMs: t1 - t0,
    encodeMs: t2 - t1,
    base64Ms: t3 - t2,
    writeMs: t4 - t3,
    pngKB: Math.round(png.length / 1024),
  };
  ctx.log.info(TAG, 'drawn on the device', timings);

  const notePath = `${noteDir(root)}/Render test ${stamp}.note`;
  await ctx.files.mkdir(noteDir(root));
  const created = await ctx.sdk.createNote({
    notePath,
    template,
    mode: 0,
    isPortrait: true,
  });
  ctx.log.info(TAG, `createNote ${describe(created)}`, {notePath, template});
  if (!created.ok) {
    return created.code === 102
      ? 'Open any note first, then run P9 from that note.'
      : `Couldn't create the note: ${describe(created)}`;
  }
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(notePath, 0);
  ctx.log.info(TAG, `openNote ${describe(opened)}`);
  return [
    `Drawn in ${timings.drawMs} ms, PNG made in ${timings.encodeMs} ms (${
      timings.pngKB
    } KB), written in ${timings.base64Ms + timings.writeMs} ms.`,
    opened.ok
      ? 'Compare this page with "Mini - sample-1".'
      : `Created "Render test ${stamp}"; open it from Note/SupernotePuzzles.`,
  ].join('\n');
}
