/**
 * Renders the pictures the plugin ships (the Wordle feedback tiles, the
 * toolbar icon and the glyph atlas for drawing pages on the device) into
 * src/assets/, and the sample Mini's page into a test-only file
 * (__tests__/helpers/) that the on-device renderer is compared with.
 * Game pages themselves are drawn on the device.
 *
 *   npm run render-templates            # regenerate + write previews/
 *   npm run render-templates -- --check # fail if the generated file is stale
 *
 * PNGs are 8-bit RGB without alpha, at the exact page size (the format
 * Ink2Task uses for Manta templates). Fonts: Libre Franklin (OFL), loaded
 * from scripts/fonts only, so output doesn't depend on system fonts.
 */
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {Resvg} from '@resvg/resvg-js';
import {PNG} from 'pngjs';
import {MANTA_PAGE} from '../src/layout/page';
import {miniLayout} from '../src/layout/mini';
import {TILE_GREY, WORDLE_TILE} from '../src/layout/wordle';
import {SAMPLE_MINI} from '../src/puzzles/sample';
import {layoutToSvg, TEMPLATE_FONT_FAMILY} from '../src/render/svg';
import {GLYPH_SETS, glyphsSource, renderGlyphSet} from './glyphs';

const ROOT = resolve(__dirname, '..');
const FONT_DIR = join(ROOT, 'scripts', 'fonts');
const OUT_FILE = join(ROOT, 'src', 'assets', 'templates.generated.ts');
const SAMPLE_FILE = join(
  ROOT,
  '__tests__',
  'helpers',
  'sampleMiniTemplate.generated.ts',
);
const GLYPH_FILE = join(ROOT, 'src', 'assets', 'glyphs.generated.ts');
const ICON_FILE = join(ROOT, 'assets', 'icon.png');
const PREVIEW_DIR = join(ROOT, 'previews');

const FONT_FILES = [
  'LibreFranklin-Regular.ttf',
  'LibreFranklin-SemiBold.ttf',
  'LibreFranklin-Bold.ttf',
].map(f => join(FONT_DIR, f));

function rasterise(svg: string): Buffer {
  const resvg = new Resvg(svg, {
    fitTo: {mode: 'original'},
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: false,
      defaultFontFamily: TEMPLATE_FONT_FAMILY,
    },
  });
  return resvg.render().asPng();
}

/** RGBA PNG (from resvg) → PNG with the given colour type, composited on white. */
function reencode(png: Buffer, colorType: 2 | 6): Buffer {
  const img = PNG.sync.read(png);
  if (colorType === 2) {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      d[i] = Math.round(d[i] * a + 255 * (1 - a));
      d[i + 1] = Math.round(d[i + 1] * a + 255 * (1 - a));
      d[i + 2] = Math.round(d[i + 2] * a + 255 * (1 - a));
      d[i + 3] = 255;
    }
  }
  return PNG.sync.write(img, {
    colorType,
    inputColorType: 6,
    inputHasAlpha: true,
    deflateLevel: 9,
  });
}

function sha(buf: Buffer): string {
  return createHash('sha256').update(buf).digest('hex').slice(0, 10);
}

/** 48×48 toolbar icon: a tiny crossword grid. Transparent background. */
function iconSvg(): string {
  const cells: string[] = [];
  const black = new Set(['0,2', '2,0', '1,1']);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const x = 6 + c * 12;
      const y = 6 + r * 12;
      cells.push(
        black.has(`${r},${c}`)
          ? `<rect x="${x}" y="${y}" width="12" height="12" fill="#000000"/>`
          : `<rect x="${x + 1}" y="${
              y + 1
            }" width="10" height="10" fill="none" stroke="#000000" stroke-width="2"/>`,
      );
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" shape-rendering="crispEdges">
<rect x="5" y="5" width="38" height="38" fill="none" stroke="#000000" stroke-width="2"/>
${cells.join('\n')}
</svg>`;
}

interface Rendered {
  id: string;
  width: number;
  height: number;
  sha: string;
  png: Buffer;
}

/** The four kinds of Wordle tile: solid or see-through, dark or light grey. */
const TILE_KINDS = [
  'solid-light',
  'solid-dark',
  'clear-light',
  'clear-dark',
] as const;

function renderAll(): {
  sample: Rendered;
  wordleTiles: Record<string, Rendered>;
  icon: Buffer;
} {
  const icon = reencode(rasterise(iconSvg()), 6);
  const sample = (() => {
    const layout = miniLayout(SAMPLE_MINI, MANTA_PAGE).page;
    const png = reencode(rasterise(layoutToSvg(layout)), 2);
    return {
      id: layout.id,
      width: layout.size.width,
      height: layout.size.height,
      sha: sha(png),
      png,
    };
  })();
  const makeTile = (kind: string, side: number, idPrefix: string): Rendered => {
    const grey = kind.endsWith('dark') ? TILE_GREY.dark : TILE_GREY.light;
    const img = new PNG({width: side, height: side});
    for (let i = 0; i < side * side; i++) {
      if (kind.startsWith('solid')) {
        img.data[4 * i] = grey;
        img.data[4 * i + 1] = grey;
        img.data[4 * i + 2] = grey;
        img.data[4 * i + 3] = 255;
      } else {
        // Black at the alpha that shows `grey` over white: ink stays black.
        img.data[4 * i] = 0;
        img.data[4 * i + 1] = 0;
        img.data[4 * i + 2] = 0;
        img.data[4 * i + 3] = 255 - grey;
      }
    }
    const png = PNG.sync.write(img, {
      colorType: kind.startsWith('solid') ? 2 : 6,
      inputColorType: 6,
      inputHasAlpha: true,
      deflateLevel: 9,
    });
    return {
      id: `${idPrefix}-${kind}`,
      width: side,
      height: side,
      sha: sha(png),
      png,
    };
  };
  const wordleTiles: Record<string, Rendered> = {};
  for (const kind of TILE_KINDS) {
    // The four kinds at the size of a square's inside.
    wordleTiles[kind] = makeTile(kind, WORDLE_TILE, 'wtile');
  }
  return {sample, icon, wordleTiles};
}

const entry = (r: Rendered) =>
  `  {id: '${r.id}', width: ${r.width}, height: ${r.height}, sha: '${
    r.sha
  }', base64: '${r.png.toString('base64')}'}`;

function generatedSource(wordleTiles: Record<string, Rendered>): string {
  return `// Generated by scripts/render-templates.ts. Do not edit; run \`npm run render-templates\`.
/* eslint-disable */
export interface EmbeddedPng {
  id: string;
  width: number;
  height: number;
  /** First 10 hex chars of the PNG's SHA-256; part of the file name on the device. */
  sha: string;
  base64: string;
}

/** Wordle (M3): feedback tiles sized to a square's inside. */
export const WORDLE_TILES: Record<string, EmbeddedPng> = {
${Object.entries(wordleTiles)
  .map(([k, r]) => `  '${k}': ${entry(r).trim()},`)
  .join('\n')}
};
`;
}

/** Test-only: the sample Mini as resvg draws it, to compare the device renderer with. */
function sampleSource(sample: Rendered): string {
  return `// Generated by scripts/render-templates.ts. Do not edit; run \`npm run render-templates\`.
/* eslint-disable */
import type {EmbeddedPng} from '../../src/assets/templates.generated';

/** The sample Mini's page (${
    sample.id
  }), drawn by resvg at development time. */
export const SAMPLE_MINI_TEMPLATE: EmbeddedPng = ${entry(sample).trim()};
`;
}

/** The glyph atlas for drawing pages on the device (M2). */
function glyphAtlasSource(): string {
  const fontFor = (weight: number) =>
    FONT_FILES[weight >= 700 ? 2 : weight >= 600 ? 1 : 0];
  return glyphsSource(
    GLYPH_SETS.map(spec =>
      renderGlyphSet(
        spec,
        fontFor(spec.weight),
        FONT_FILES,
        TEMPLATE_FONT_FAMILY,
      ),
    ),
  );
}

function main(): void {
  const check = process.argv.includes('--check');
  const {sample, icon, wordleTiles} = renderAll();
  const source = generatedSource(wordleTiles);
  const sampleTs = sampleSource(sample);
  const glyphs = glyphAtlasSource();

  if (check) {
    const current = readFileSync(OUT_FILE, 'utf8');
    const sampleNow = readFileSync(SAMPLE_FILE, 'utf8');
    const iconNow = readFileSync(ICON_FILE);
    const glyphsNow = readFileSync(GLYPH_FILE, 'utf8');
    if (
      current !== source ||
      sampleNow !== sampleTs ||
      !iconNow.equals(icon) ||
      glyphsNow !== glyphs
    ) {
      console.error(
        'Templates are stale: run `npm run render-templates` and commit the result.',
      );
      process.exit(1);
    }
    console.log('Templates are up to date.');
    return;
  }

  mkdirSync(join(ROOT, 'src', 'assets'), {recursive: true});
  writeFileSync(OUT_FILE, source);
  writeFileSync(SAMPLE_FILE, sampleTs);
  writeFileSync(GLYPH_FILE, glyphs);
  writeFileSync(ICON_FILE, icon);
  mkdirSync(PREVIEW_DIR, {recursive: true});
  writeFileSync(join(PREVIEW_DIR, `${sample.id}.png`), sample.png);
  writeFileSync(join(PREVIEW_DIR, 'icon.png'), icon);
  console.log(`Assets: ${(source.length / 1024).toFixed(0)} KB in ${OUT_FILE}`);
  console.log(
    `Glyph atlas: ${(glyphs.length / 1024).toFixed(0)} KB in ${GLYPH_FILE}`,
  );
  console.log(`Wrote ${SAMPLE_FILE} and previews in ${PREVIEW_DIR}`);
}

main();
