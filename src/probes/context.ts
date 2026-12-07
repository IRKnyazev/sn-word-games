import type {LogSink, Logger} from '../diag/logger';
import type {ElementLike, Fetcher, Files, Sdk} from '../sdk/types';
import type {StateStore} from '../state/store';
import type {ProbeState} from './state';

export interface Unsubscribe {
  remove(): void;
}

/** Everything a probe needs, injected so probes run against fakes in tests. */
export interface ProbeContext {
  sdk: Sdk;
  files: Files;
  log: Logger;
  fetch: Fetcher;
  state: ProbeState;
  now: () => number;
  date: () => Date;
  /** Per-note puzzle state (checks, reveals). */
  store: StateStore;
  /** The log file sink; attached only once FILE:WRITE is granted. */
  makeLogSink: () => LogSink;
  /** Subscribes to pen-up events (only while P2 is armed). */
  listenPenUp: (onElements: (elements: ElementLike[]) => void) => Unsubscribe;
  /** Waits (a real timer when not given). */
  sleep?: (ms: number) => Promise<void>;
}

export function sleep(ctx: ProbeContext, ms: number): Promise<void> {
  return ctx.sleep
    ? ctx.sleep(ms)
    : new Promise(resolve => setTimeout(resolve, ms));
}
