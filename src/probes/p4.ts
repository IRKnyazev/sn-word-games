/**
 * P4 page buttons. Every motion event comes through here, so the hot path
 * (pen moves while writing) returns immediately and SDK calls only happen
 * after a completed tap inside a TAP/READ zone. Taps act only on a probe
 * note and when canHandwrite() isn't false (taps through the top menu).
 * Silent on other notes unless P4 logging is armed.
 */
import {isGameNotePath, isMidiNotePath, onGamePage} from '../app/games';
import {isMcNotePath} from '../app/mc';
import {contains, type Point} from '../layout/geometry';
import {MC_HINT_ZONE, MC_HINT_ZONES} from '../layout/mc';
import {miniLayout, MIDI_TAB_ZONES} from '../layout/mini';
import {MANTA_PAGE, probeZones} from '../layout/probe';
import type {Zone} from '../layout/types';
import {SAMPLE_MINI} from '../puzzles/sample';
import {isProbeNotePath} from '../sdk/paths';
import {describe} from '../sdk/result';
import type {ProbeContext} from './context';
import type {RunResult} from './runner';
import {TAP_DEBOUNCE_MS} from './state';
import {ACTION, TapDetector, toolName, type MotionLike, type Tap} from './tap';

const TAG = 'P4';

export interface TapActions {
  /** P1 READ on a probe note. */
  read: () => Promise<RunResult>;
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
 * Buttons on game pages sit where the probe pages' TAP/READ are; the Wordle
 * page puts them at the Mini's spots (tested in layout/wordle).
 */
const PUZZLE_ZONES: Zone[] = miniLayout(SAMPLE_MINI, MANTA_PAGE).page.zones;

export function armP4(ctx: ProbeContext): string {
  ctx.state.arm('p4', ctx.now());
  ctx.log.info(
    TAG,
    'armed for 10 minutes: logging every pen/finger down and up',
  );
  return 'P4 logging on for 10 minutes. Tap TAP with a finger, then with the pen; then open another note and tap the same spot; then tap TAP while the top menu is open over it.';
}

export function createMotionHandler(
  ctx: ProbeContext,
  actions: TapActions,
): (ev: MotionLike) => void {
  const detector = new TapDetector([
    ...probeZones(MANTA_PAGE),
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
  function run(tap: Tap, armed: boolean, extra: TapExtra): void {
    handleTap(ctx, tap, armed, actions, extra)
      .catch(e => ctx.log.error(TAG, `tap handler: ${String(e)}`))
      .finally(() => {
        ctx.state.endTap();
        const next = waiting;
        waiting = null;
        const now = ctx.now();
        if (next && ctx.state.tryBeginTap(now)) {
          run(next, ctx.state.isArmed('p4', now), {waited: true});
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
    const now = ctx.now();
    const p4 = ctx.state.isArmed('p4', now);
    if (p4 || ctx.state.isArmed('p2', now)) {
      ctx.state.addMotion({
        at: now,
        action: ev.action,
        toolType: ev.toolType ?? 0,
        x: ev.x,
        y: ev.y,
        pointerCount: ev.pointerCount ?? 1,
      });
    }
    if (p4) {
      ctx.log.info(
        TAG,
        `motion action=${ev.action} tool=${toolName(
          ev.toolType,
        )} at (${Math.round(ev.x)},${Math.round(ev.y)}) pointers=${
          ev.pointerCount ?? 1
        }`,
      );
    }
    const tap = detector.feed(ev);
    if (!tap) {
      return;
    }
    // Claimed synchronously, so two quick taps can't both get past the checks.
    if (!ctx.state.tryBeginTap(now)) {
      if (TAB_IDS.has(tap.zone.id)) {
        // Kept (the latest only), and run when the running tap is done.
        waiting = tap;
      } else if (p4) {
        ctx.log.info(
          TAG,
          `tap ${tap.zone.id} ignored: previous tap still running`,
        );
      }
      return;
    }
    run(tap, p4, {});
  };
}

const TAB_IDS = new Set(['ACROSS', 'DOWN']);

export interface TapExtra {
  /** The tap came while another tap ran, and waited for it. */
  waited?: boolean;
}

export async function handleTap(
  ctx: ProbeContext,
  tap: Tap,
  armed: boolean,
  actions: TapActions,
  extra: TapExtra = {},
): Promise<void> {
  const path = await ctx.sdk.getCurrentFilePath();
  const hw = await ctx.sdk.canHandwrite();
  const kind = !path.ok
    ? 'none'
    : isProbeNotePath(path.value)
    ? 'probe'
    : isGameNotePath(path.value)
    ? 'puzzle'
    : 'none';
  // Which printed button this is depends on the kind of note.
  const zones =
    kind === 'probe'
      ? probeZones(MANTA_PAGE)
      : kind === 'puzzle'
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
  const debounced = !tab && now - ctx.state.lastFireAt < TAP_DEBOUNCE_MS;
  const busy = ctx.state.isBusy(now);
  const fire = button !== null && onPage && !debounced && !busy;
  const loud = armed || kind !== 'none';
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
  if (button === 'READ' || button === 'CHECK') {
    const res = await (button === 'READ' ? actions.read() : actions.check());
    ctx.state.lastFireAt = ctx.now();
    await ctx.sdk.showDialog(res.summary, res.ok);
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
      await ctx.sdk.showDialog(res.summary, res.ok);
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
      await ctx.sdk.showDialog(res.summary, res.ok);
    }
    return;
  }
  const shown = await ctx.sdk.showDialog(`TAP received (${tap.tool}).`);
  ctx.log.info(TAG, `dialog ${describe(shown)}`);
  await ctx.log.flush();
}
