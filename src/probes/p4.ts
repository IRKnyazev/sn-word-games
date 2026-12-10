/**
 * Page buttons. Every motion event comes through here, so the hot path
 * (pen moves while writing) returns immediately and SDK calls only happen
 * after a completed tap inside a button's zone. Taps act only on a game
 * note's own page and when canHandwrite() is true (not through the top
 * menu). Silent on other notes and documents.
 */
import {isGameNotePath, isMidiNotePath, onGamePage} from '../app/games';
import {isMcNotePath} from '../app/mc';
import {sayOverNote} from '../app/notes';
import {contains, type Point} from '../layout/geometry';
import {MC_HINT_ZONE, MC_HINT_ZONES} from '../layout/mc';
import {miniLayout, MIDI_TAB_ZONES} from '../layout/mini';
import {MANTA_PAGE} from '../layout/page';
import type {Zone} from '../layout/types';
import {SAMPLE_MINI} from '../puzzles/sample';
import {describe} from '../sdk/result';
import type {ProbeContext} from './context';
import type {RunResult} from './runner';
import {TAP_DEBOUNCE_MS} from './state';
import {ACTION, TapDetector, type MotionLike, type Tap} from './tap';

const TAG = 'tap';

export interface TapActions {
  /** CHECK on a puzzle note. */
  check: () => Promise<RunResult>;
  /** REVEAL on a puzzle note: opens the Puzzles view on the reveal screen. */
  reveal: () => Promise<void>;
  /**
   * A hint button on a Minute Cryptic note: "HINT", or "HINT-1" … (page
   * version 4). Its summary is '' when there's nothing to show.
   */
  hint?: (zone: string) => Promise<RunResult>;
  /**
   * ACROSS / DOWN on a Midi with one list at a time; `penAt` where a pen
   * tap touched (its dot is waited for, unless the tap `waited` behind
   * another: that one has usually tidied the dot already).
   */
  clues?: (
    to: 'across' | 'down',
    penAt?: Point,
    waited?: boolean,
  ) => Promise<RunResult>;
}

/**
 * REVEAL and CHECK: the same spots on every game page (the Wordle and
 * Minute Cryptic pages put them at the Mini's; tested in their layouts).
 */
export const PUZZLE_ZONES: Zone[] = miniLayout(SAMPLE_MINI, MANTA_PAGE).page
  .zones;

export function createMotionHandler(
  ctx: ProbeContext,
  actions: TapActions,
): (ev: MotionLike) => void {
  const detector = new TapDetector([
    ...PUZZLE_ZONES,
    ...MIDI_TAB_ZONES,
    // After the tabs, which it overlaps: on a Midi a tap there stays a tab
    // tap. handleTap picks the button by the note.
    MC_HINT_ZONE,
    ...MC_HINT_ZONES,
  ]);
  /**
   * A tab tap that comes while another tap runs waits for it (build 1072:
   * quick taps were dropped, and the screen didn't change). Only the latest
   * waits. It runs even on the tab that just ran: its switch removes its dot
   * (build 1073: a tap on that tab was let go).
   */
  let waiting: Tap | null = null;
  function run(tap: Tap, extra: TapExtra): void {
    handleTap(ctx, tap, actions, extra)
      .catch(e => ctx.log.error(TAG, `tap handler: ${String(e)}`))
      .finally(() => {
        ctx.state.endTap();
        const next = waiting;
        waiting = null;
        const now = ctx.now();
        if (next && ctx.state.tryBeginTap(now)) {
          run(next, {waited: true});
        }
      });
  }

  return ev => {
    // Hot path: only down, up and cancel matter (moves, hovers, others don't).
    if (
      ev.action !== ACTION.down &&
      ev.action !== ACTION.up &&
      ev.action !== ACTION.cancel
    ) {
      return;
    }
    const tap = detector.feed(ev);
    if (!tap) {
      return;
    }
    // Claimed synchronously, so two quick taps can't both get past the checks.
    if (!ctx.state.tryBeginTap(ctx.now())) {
      if (TAB_IDS.has(tap.zone.id)) {
        // Kept (the latest only), and run when the running tap is done.
        waiting = tap;
      } else {
        logDropped(ctx, tap).catch(() => undefined);
      }
      return;
    }
    run(tap, {});
  };
}

/**
 * A tap that came while another was handled is let go; on a game note it
 * is logged, so a page that seems dead shows why (build 1112: taps on a new
 * Mini left no trace). Other notes' taps stay unlogged.
 */
async function logDropped(ctx: ProbeContext, tap: Tap): Promise<void> {
  const since = ctx.state.tapSince;
  const path = await ctx.sdk.getCurrentFilePath();
  if (!path.ok || !isGameNotePath(path.value)) {
    return;
  }
  ctx.log.info(
    TAG,
    `tap ${tap.zone.id} by ${tap.tool} → dropped: the tap before is still being handled`,
    {forMs: since === 0 ? 0 : ctx.now() - since},
  );
}

const TAB_IDS = new Set(['ACROSS', 'DOWN']);

export interface TapExtra {
  /** The tap came while another tap ran, and waited for it. */
  waited?: boolean;
}

export async function handleTap(
  ctx: ProbeContext,
  tap: Tap,
  actions: TapActions,
  extra: TapExtra = {},
): Promise<void> {
  const path = await ctx.sdk.getCurrentFilePath();
  const hw = await ctx.sdk.canHandwrite();
  const kind = path.ok && isGameNotePath(path.value) ? 'puzzle' : 'none';
  // Which printed button this is depends on the game.
  const zones =
    kind === 'puzzle'
      ? [
          ...PUZZLE_ZONES,
          // The tabs only on a Midi (they print on newer Midi pages; on
          // others switchClues does nothing), HINT only on a Minute Cryptic.
          ...(path.ok && isMidiNotePath(path.value) ? MIDI_TAB_ZONES : []),
          // A Minute Cryptic's hint buttons before HINT, whose spot holds
          // the middle one (the game knows which its page printed).
          ...(path.ok && isMcNotePath(path.value)
            ? [...MC_HINT_ZONES, MC_HINT_ZONE]
            : []),
        ]
      : [];
  const hit = zones.find(z => contains(z.rect, tap.at))?.id ?? null;
  // On a game note, only the game's own page has the buttons.
  const otherPage =
    hit !== null && kind === 'puzzle' && path.ok
      ? !(await onGamePage(ctx, path.value))
      : false;
  const button = otherPage ? null : hit;
  // The note must say it is on screen and taking handwriting. An error
  // (e.g. 118 "handwriting app not open" in the file manager, where the
  // keyboard sits over the buttons) or false (a menu over the page) blocks.
  const onPage = hw.ok && hw.value === true;
  const now = ctx.now();
  // The tabs aren't debounced: a tap during a switch waits for it, and
  // another tap later shows the list again (build 1072: quick taps were
  // dropped).
  const tab = button === 'ACROSS' || button === 'DOWN';
  const debounced =
    !tab &&
    button === ctx.state.lastFireButton &&
    now - ctx.state.lastFireAt < TAP_DEBOUNCE_MS;
  const busy = ctx.state.isBusy(now);
  const fire = button !== null && onPage && !debounced && !busy;
  // Taps on other notes and documents aren't logged (their names are the
  // owner's own).
  const loud = kind !== 'none';
  if (loud) {
    ctx.log.info(
      TAG,
      `tap ${button ?? tap.zone.id} by ${tap.tool} at (${Math.round(
        tap.at.x,
      )},${Math.round(tap.at.y)}) moved=${Math.round(tap.moved)} → ${
        fire ? 'FIRE' : 'ignored'
      }`,
      {
        path: path.ok ? path.value : describe(path),
        canHandwrite: hw.ok ? hw.value : describe(hw),
        note: otherPage ? `${kind}, another page` : kind,
        debounced,
        busy,
        ...(extra.waited ? {waited: true} : {}),
      },
    );
  }
  if (!fire) {
    if (loud) {
      await ctx.log.flush();
    }
    return;
  }
  ctx.state.lastFireAt = now;
  ctx.state.lastFireButton = button;
  // The outcome is shown without waiting for OK (sayOverNote): the tap is
  // done once its work is, so a dialog closed some other way can't hold
  // the page buttons (build 1112).
  if (button === 'CHECK') {
    const res = await actions.check();
    ctx.state.lastFireAt = ctx.now();
    await sayOverNote(ctx, res.summary, res.ok);
    return;
  }
  if (button === 'REVEAL') {
    await actions.reveal();
    ctx.state.lastFireAt = ctx.now();
    await ctx.log.flush();
    return;
  }
  if ((button === 'HINT' || button?.startsWith('HINT-')) && actions.hint) {
    const res = await actions.hint(button);
    ctx.state.lastFireAt = ctx.now();
    // Quiet when the owner closed the hint question.
    if (!res.ok || res.summary) {
      await sayOverNote(ctx, res.summary, res.ok);
    }
    return;
  }
  if ((button === 'ACROSS' || button === 'DOWN') && actions.clues) {
    const res = await actions.clues(
      button === 'ACROSS' ? 'across' : 'down',
      tap.tool === 'pen' ? tap.at : undefined,
      ...(extra.waited ? [true] : []),
    );
    ctx.state.lastFireAt = ctx.now();
    // Quiet when it worked: the page shows it.
    if (!res.ok || res.summary) {
      await sayOverNote(ctx, res.summary, res.ok);
    }
    return;
  }
  // A zone with no button here (the tabs on a Mini, a hint on a crossword).
  await ctx.log.flush();
}
