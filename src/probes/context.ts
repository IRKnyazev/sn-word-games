import type {LogSink, Logger} from '../diag/logger';
import type {Fetcher, Files, Sdk} from '../sdk/types';
import type {StateStore} from '../state/store';
import type {ProbeState} from './state';

/** Everything a game action needs, injected so it runs against fakes in tests. */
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
}
