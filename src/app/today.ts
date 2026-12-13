/**
 * "Today's Mini" (M2.1) and "Today's Midi": get the NYT's current puzzle,
 * draw its page on the device, make the note and open it ("Another day":
 * a date's puzzle). CHECK and REVEAL then work as for the sample, finding
 * the puzzle through src/puzzles/repository.ts. The Midi is the same feed,
 * bigger; its page is laid out by planMidi (one page, owner's choice).
 *
 * Never logs clues or answers: only sizes, timings and statuses.
 */
import {GLYPH_SETS} from '../assets/glyphs.generated';
import {cluePageLayouts} from '../layout/clues';
import {
  MIDI_LAYOUT_VERSION,
  miniCluesFit,
  miniLayout,
  midiTag,
  planMidiPanel,
} from '../layout/mini';
import {buildGridPuzzle, type GridKind, type GridPuzzle} from '../model/grid';
import {fetchMiniFeed} from '../nyt/feed';
import {
  FeedError,
  kindName,
  longDate,
  parseMiniFeed,
  puzzleDate,
} from '../nyt/mini';
import {clockTime, crosswordReleaseUtc} from '../nyt/release';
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
import {localDate, templateDir} from '../sdk/paths';
import {describe, insertSucceeded} from '../sdk/result';
import {puzzleIdFromTemplate, resetState, switchClues} from './mini';
import {placeThemePicture} from './theme';
import {
  createGameNote,
  existingGameNote,
  openItYourself,
  sayOverNote,
  type GameNoteKey,
} from './notes';

const TAG = 'today';

let glyphs: GlyphLibrary | null = null;

export function feedErrorMessage(
  e: unknown,
  kind: GridKind = 'mini',
  which: "Today's" | 'This' = "Today's",
): string {
  const name = `${which} ${kindName(kind)}`;
  if (e instanceof FeedError) {
    switch (e.problem) {
      case 'rebus':
        return `${name} has a square with more than one letter, which this version can't play yet.`;
      case 'size':
        return `${name} has a grid this version can't lay out (${e.message}).`;
      default:
        return `${name} came in a shape this version doesn't know. Please send the log.`;
    }
  }
  return `Couldn't read ${name.charAt(0).toLowerCase()}${name.slice(
    1,
  )}. Please send the log.`;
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
  const png = encodeGreyAsRgbPng(
    canvas.pixels,
    canvas.width,
    canvas.height,
    canvas.changed,
  );
  const t2 = ctx.now();
  ctx.state.heartbeat(t2);
  const root = ctx.files.externalRoot;
  // A Midi's name records its layout (see MidiFixed).
  const tag =
    puzzle.kind === 'midi'
      ? `${midiTag(planMidiPanel(puzzle), MIDI_LAYOUT_VERSION)}-`
      : '';
  const path = `${templateDir(root)}/${puzzle.kind}-${tag}${
    puzzle.id
  }-${contentId10(png)}.png`;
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
 * A Crossword's clue pages, drawn and saved as templates, in order. Named
 * by date and page ("xwclues-<date>-p1-<sha>"), so no page of them is taken
 * for the puzzle's own.
 */
async function drawCluePages(
  ctx: ProbeContext,
  puzzle: GridPuzzle,
): Promise<string[]> {
  const t0 = ctx.now();
  glyphs ??= new GlyphLibrary(GLYPH_SETS);
  const root = ctx.files.externalRoot;
  const date = puzzleDate(puzzle.id) ?? 'x';
  const paths: string[] = [];
  const pages = cluePageLayouts(puzzle);
  for (let k = 0; k < pages.length; k++) {
    const canvas = renderLayout(pages[k], glyphs);
    ctx.state.heartbeat(ctx.now());
    const png = encodeGreyAsRgbPng(
      canvas.pixels,
      canvas.width,
      canvas.height,
      canvas.changed,
    );
    ctx.state.heartbeat(ctx.now());
    const path = `${templateDir(root)}/xwclues-${date}-p${k + 1}-${contentId10(
      png,
    )}.png`;
    if (!(await ctx.files.exists(path))) {
      await ctx.files.writeBase64(path, encodeBase64(png));
    }
    paths.push(path);
  }
  ctx.log.info(TAG, 'clue pages drawn', {
    pages: paths.length,
    ms: ctx.now() - t0,
  });
  return paths;
}

/**
 * Adds the clue pages after the grid page of a note just made (before it
 * is opened). Returns how many went in.
 */
async function addCluePages(
  ctx: ProbeContext,
  notePath: string,
  paths: readonly string[],
): Promise<number> {
  for (let k = 0; k < paths.length; k++) {
    const r = await ctx.sdk.insertNotePage({
      notePath,
      page: k + 1,
      template: paths[k],
    });
    if (!insertSucceeded(r)) {
      // The code only: a message could name the note.
      ctx.log.warn(TAG, 'clue page not added', {
        page: k + 1,
        code: r.ok ? String(r.value) : r.code ?? '-',
      });
      return k;
    }
  }
  ctx.log.info(TAG, 'clue pages added', {pages: paths.length});
  return paths.length;
}

/**
 * Which page of a Crossword's note is its grid: found by its template, as
 * where an added page goes isn't documented. The first page if unknown.
 */
async function gridPageOf(
  ctx: ProbeContext,
  notePath: string,
  id: string,
): Promise<number> {
  const total = await ctx.sdk.getNoteTotalPageNum(notePath);
  const n = total.ok ? Math.min(Number(total.value) || 0, 8) : 0;
  for (let i = 0; i < n; i++) {
    const t = await ctx.sdk.getNotePageTemplate(notePath, i);
    const name = t.ok ? (t.value as {name?: unknown} | null)?.name : null;
    if (puzzleIdFromTemplate(name) === id) {
      ctx.log.info(TAG, 'grid page', {page: i, pages: n});
      return i;
    }
  }
  ctx.log.info(TAG, 'grid page not found by template', {pages: n});
  return 0;
}

interface Current {
  puzzle: GridPuzzle;
  /** Said in the dialog when this isn't today's (or the NYT's current). */
  note?: string;
}

/**
 * The NYT's newest is from before the owner's today: today's isn't out yet
 * (owner, in the Philippines, build 1088: in the morning the crosswords
 * were yesterday's, without a word; see nyt/release.ts). Says when it comes
 * out and asks whether to open the newest instead: `go` with a line for
 * the dialog, or not, with the text for it.
 */
async function notOutYet(
  ctx: ProbeContext,
  kind: GridKind,
  newest: string,
  today: string,
): Promise<{go: true; note: string} | {go: false; message: string}> {
  const name = kindName(kind);
  const at = crosswordReleaseUtc(today);
  const wait = at - ctx.date().getTime();
  const when = wait > 0 ? `at ${clockTime(at)} your time` : 'soon';
  // The wait only: the clock time would say roughly where the owner is.
  ctx.log.info(TAG, `today's ${name} isn't out yet`, {
    newest,
    today,
    waitMin: Math.max(0, Math.round(wait / 60000)),
  });
  const day = longDate(newest).split(',')[0];
  const asked = await ctx.sdk.confirm(
    `Today's ${name} (${longDate(
      today,
    )}) isn't out yet. The NYT puts it out ${when}: 10 p.m. New York time the evening before (6 p.m. for Sunday's).\n\nOpen ${day}'s ${name} instead?`,
    `Open ${day}'s`,
    'Not now',
  );
  const go = asked.ok && asked.value === true;
  ctx.log.info(TAG, go ? `opening ${day}'s instead` : 'not now');
  return go
    ? {go, note: `This is ${day}'s ${name}. Today's comes out ${when}.`}
    : {
        go,
        message: `Today's ${name} isn't out yet: it comes out ${when}. Tap Today's ${name} again then.`,
      };
}

/**
 * The current Mini: today's kept copy if there is one, else from the NYT
 * when online (its publication date names it), else the newest one kept. A
 * feed already kept for that date always wins, so a printed page and CHECK
 * never disagree (M2.1 review).
 */
async function currentPuzzle(
  ctx: ProbeContext,
  kind: GridKind,
): Promise<Current | string> {
  const name = kindName(kind);
  // Today's is kept: no download (owner, build 1112: with no internet each
  // tap waited 20 s for the NYT before opening the copy already here).
  const latest = await latestKeptDate(ctx, kind);
  if (latest && latest >= localDate(ctx.date())) {
    const kept = await loadPuzzle(ctx, nytId(latest, kind));
    if (kept) {
      ctx.log.info(TAG, `today's ${name} is ${kept.id} (kept)`);
      return {puzzle: kept};
    }
  }
  const got = await fetchMiniFeed(ctx, undefined, kind);
  if (got.ok) {
    let fresh: GridPuzzle;
    try {
      fresh = buildGridPuzzle(parseMiniFeed(got.json, kind));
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
      return feedErrorMessage(e, kind);
    }
    // The NYT's date for it ("nyt-daily-2026-12-13" → 2026-12-13).
    const date = puzzleDate(fresh.id) ?? fresh.id.slice(-10);
    const today = localDate(ctx.date());
    let note: string | undefined;
    if (date < today) {
      const ask = await notOutYet(ctx, kind, date, today);
      if (!ask.go) {
        return ask.message;
      }
      note = ask.note;
    }
    const kept = await loadPuzzle(ctx, fresh.id);
    if (kept) {
      ctx.log.info(TAG, `today's ${name} is ${kept.id} (already kept)`);
      return {puzzle: kept, note};
    }
    if (!(await saveFeed(ctx, date, got.json, kind))) {
      return `Couldn't keep today's ${name} in the plugin's folder, so no note was made.`;
    }
    ctx.log.info(TAG, `today's ${name} is ${fresh.id}`, {
      grid: `${fresh.width}×${fresh.height}`,
      entries: fresh.entries.length,
      // Counts only.
      ...(fresh.circled ? {circled: fresh.circled.length} : {}),
      ...(fresh.shaded ? {shaded: fresh.shaded.length} : {}),
    });
    return {puzzle: fresh, note};
  }
  // Offline (or refused): an older kept one is only offered (owner, build
  // 1112: yesterday's opened without a word, the note said why but the
  // menu was already closed).
  const kept = latest ? await loadPuzzle(ctx, nytId(latest, kind)) : null;
  if (!kept || !latest) {
    return got.message;
  }
  const today = localDate(ctx.date());
  if (latest >= today) {
    ctx.log.info(TAG, `couldn't fetch; today's is kept (${kept.id})`);
    return {puzzle: kept};
  }
  return offerKept(ctx, kind, kept, latest, today, got);
}

/**
 * Today's crossword couldn't be fetched and an older one is kept: says why
 * and asks before opening it. The dates only go to the log.
 */
async function offerKept(
  ctx: ProbeContext,
  kind: GridKind,
  kept: GridPuzzle,
  latest: string,
  today: string,
  failed: {message: string; offline?: boolean},
): Promise<Current | string> {
  const name = kindName(kind);
  const why = failed.message;
  // Wi-Fi is the advice only when nothing answered at all.
  const howToGetToday = failed.offline
    ? ` (To get today's, turn Wi-Fi on and tap Today's ${name} again.)`
    : '';
  const day = longDate(latest).split(',')[0];
  const asked = await ctx.sdk.confirm(
    `${why}\n\nToday's ${name} (${longDate(
      today,
    )}) isn't on this Supernote yet. The newest ${name} here is ${longDate(
      latest,
    )}.\n\nOpen it now?${howToGetToday}`,
    `Open ${day}'s`,
    'Not now',
  );
  const go = asked.ok && asked.value === true;
  ctx.log.info(
    TAG,
    `couldn't fetch; offered the kept one: ${go ? 'open' : 'not now'}`,
    {
      kept: latest,
      today,
    },
  );
  return go
    ? {puzzle: kept}
    : `${why}\nToday's ${name} isn't on this Supernote yet, so nothing was opened.`;
}

/** Puzzles → Play → Today's Mini. Returns the text for the dialog. */
export function startTodaysMini(ctx: ProbeContext): Promise<string> {
  return startToday(ctx, 'mini');
}

/** Puzzles → Play → Today's Midi. Returns the text for the dialog. */
export function startTodaysMidi(ctx: ProbeContext): Promise<string> {
  return startToday(ctx, 'midi');
}

/**
 * Puzzles → Play → Today's Crossword (owner, 2026-12-13): the NYT's daily
 * crossword, a grid page and its clue pages. Returns the text for the
 * dialog.
 */
export function startTodaysCrossword(ctx: ProbeContext): Promise<string> {
  return startToday(ctx, 'daily');
}

async function startToday(ctx: ProbeContext, kind: GridKind): Promise<string> {
  const current = await currentPuzzle(ctx, kind);
  return typeof current === 'string'
    ? current
    : playPuzzle(ctx, kind, current, "Today's");
}

/**
 * Puzzles → Another day → Mini or Midi (owner, 2026-12-13: to play 11
 * December's Midi again for its theme picture): that date's puzzle, kept or fetched
 * by date (no token), in that date's note, made as Today's is. A note
 * already made for that date is reopened as it is. Returns the text for the
 * dialog.
 */
export async function startEarlier(
  ctx: ProbeContext,
  kind: GridKind,
  date: string,
): Promise<string> {
  const name = kindName(kind);
  const today = localDate(ctx.date());
  ctx.log.info(TAG, `earlier ${name}`, {date, today});
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) {
    return `There's no ${name} for that day yet.`;
  }
  const current = await puzzleOn(ctx, kind, date);
  return typeof current === 'string'
    ? current
    : playPuzzle(ctx, kind, current, 'This');
}

/** A date's Mini or Midi: the kept copy, else the NYT's by date. */
async function puzzleOn(
  ctx: ProbeContext,
  kind: GridKind,
  date: string,
): Promise<Current | string> {
  const name = kindName(kind);
  const id = nytId(date, kind);
  const day = longDate(date);
  const kept = await loadPuzzle(ctx, id);
  if (kept) {
    ctx.log.info(TAG, `${name} ${id} is kept`);
    return {puzzle: kept};
  }
  const got = await fetchMiniFeed(ctx, date, kind);
  if (!got.ok) {
    return `${got.message}\nThe ${name} for ${day} isn't on this Supernote, so nothing was opened.`;
  }
  let fresh: GridPuzzle;
  try {
    fresh = buildGridPuzzle(parseMiniFeed(got.json, kind));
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
    return feedErrorMessage(e, kind, 'This');
  }
  if (fresh.id !== id) {
    ctx.log.warn(TAG, `asked for ${id}, got ${fresh.id}`);
    return `The NYT sent another day's ${name} instead of the one for ${day}, so nothing was opened.`;
  }
  if (!(await saveFeed(ctx, date, got.json, kind))) {
    return `Couldn't keep the ${name} for ${day} in the plugin's folder, so no note was made.`;
  }
  ctx.log.info(TAG, `${name} ${id} fetched`, {
    grid: `${fresh.width}×${fresh.height}`,
    entries: fresh.entries.length,
  });
  return {puzzle: fresh};
}

/** Makes (or reopens) the note for a puzzle and opens it. */
async function playPuzzle(
  ctx: ProbeContext,
  kind: GridKind,
  current: Current,
  which: "Today's" | 'This',
): Promise<string> {
  const {puzzle, note} = current;
  const root = ctx.files.externalRoot;
  const key: GameNoteKey = {
    game: kindName(kind),
    date: puzzleDate(puzzle.id) ?? localDate(ctx.date()),
    oldKey: puzzle.id,
  };
  let notePath = await existingGameNote(ctx, key);
  const made = notePath === null;
  /** Clue pages that couldn't be added (the Crossword). */
  let cluesMissing = false;
  if (notePath !== null) {
    ctx.log.info(TAG, 'note exists, reopening');
  } else {
    if (!miniCluesFit(puzzle)) {
      ctx.log.warn(TAG, 'clue lists too long for the page');
      return `${which} ${kindName(
        kind,
      )} has more clue text than fits on the page; this version can't print it yet.`;
    }
    const template = await drawTemplate(ctx, puzzle);
    const created = await createGameNote(ctx, key, template);
    if ('message' in created) {
      return created.message;
    }
    notePath = created.path;
    await resetState(ctx, puzzle.id, notePath);
    if (puzzle.kind === 'daily') {
      const pages = await drawCluePages(ctx, puzzle);
      cluesMissing = (await addCluePages(ctx, notePath, pages)) < pages.length;
    }
  }
  const gridPage =
    puzzle.kind === 'daily' ? await gridPageOf(ctx, notePath, puzzle.id) : 0;
  await ctx.sdk.closePluginView();
  const opened = await ctx.sdk.openNote(notePath, gridPage);
  ctx.log.info(TAG, `openNote ${describe(opened)}`);
  let lead = note ? `${note}\n` : '';
  if (opened.ok && puzzle.kind === 'midi' && made) {
    // The Midi's panel is printed empty: lay the Across list into it (the
    // list on show is kept from then on). If the note isn't open yet, the
    // ACROSS tab does it. A note reopened keeps its list: read right after
    // opening, its page can show no marks yet, and laying the list in again
    // doubled them (owner, build 1115: 22 of 11 marks, then 33).
    const shown = await switchClues(ctx, 'across', {
      fresh: made,
      expectedPath: notePath,
    });
    if (shown) {
      ctx.log.info(TAG, 'Across not laid in yet');
      lead += await sayOverNote(
        ctx,
        'Tap ACROSS or DOWN to show the clues.\n',
        true,
      );
    }
  }
  if (opened.ok && made && puzzle.overlay) {
    // The theme's picture over the grid, after the clues (best-effort).
    await placeThemePicture(ctx, puzzle, notePath, gridPage);
  }
  const clues =
    puzzle.kind !== 'daily'
      ? ''
      : cluesMissing
      ? " The clue pages couldn't be added: tap a square's number to see its clues."
      : ' The clues are on the next page.';
  return opened.ok
    ? `${lead}${puzzle.title}: write your answers, then tap CHECK.${clues}`
    : await sayOverNote(ctx, openItYourself(notePath, root));
}
