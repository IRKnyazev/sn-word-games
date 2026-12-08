/** Writes the plugin's own pictures (page templates, tiles) to shared storage. */
import type {EmbeddedPng} from '../assets/templates.generated';
import {templateDir, templatePath} from '../sdk/paths';
import type {ProbeContext} from './context';

/** Writes an embedded PNG under MyStyle/SupernotePuzzles unless it's already there. */
export async function ensurePng(
  ctx: ProbeContext,
  png: EmbeddedPng,
): Promise<string> {
  const root = ctx.files.externalRoot;
  const path = templatePath(png.id, png.sha, root);
  if (!(await ctx.files.exists(path))) {
    await ctx.files.mkdir(templateDir(root));
    await ctx.files.writeBase64(path, png.base64);
    ctx.log.info('png', `wrote ${path}`, {
      bytes: Math.floor((png.base64.length * 3) / 4),
    });
  }
  return path;
}
