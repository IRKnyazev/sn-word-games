/** Mutable plugin state kept in memory for the plugin's lifetime. */

/** A run that started longer ago than this no longer blocks new runs. */
export const BUSY_STALE_MS = 3 * 60 * 1000;
/**
 * Minimum gap between two taps on the same page button (a double tap); a
 * different button isn't held back (build 1089: a hint tap 2.0 s after
 * another hint button was dropped).
 */
export const TAP_DEBOUNCE_MS = 2000;

export class ProbeState {
  busy: {name: string; since: number; token: number} | null = null;
  /** When a page-button tap started being handled (0 = none in flight). */
  tapSince = 0;
  private nextToken = 1;
  lastFireAt = 0;
  /** The page button that last fired (its double tap is debounced). */
  lastFireButton: string | null = null;

  /** Claims the busy flag; null if another run holds a fresh claim. */
  tryBegin(name: string, now: number): number | null {
    if (this.isBusy(now)) {
      return null;
    }
    const token = this.nextToken++;
    this.busy = {name, since: now, token};
    return token;
  }

  isBusy(now: number): boolean {
    return this.busy !== null && now - this.busy.since < BUSY_STALE_MS;
  }

  /** Long runs call this between steps so they don't look stale. */
  heartbeat(now: number): void {
    if (this.busy) {
      this.busy.since = now;
    }
  }

  /** Releases the claim only if it is still ours. */
  end(token: number): void {
    if (this.busy?.token === token) {
      this.busy = null;
    }
  }

  /** A page-button tap is being handled (one older than the limit isn't). */
  tapBusy(now: number): boolean {
    return this.tapSince !== 0 && now - this.tapSince < BUSY_STALE_MS;
  }

  /** Claims tap handling; false if a fresh tap is still being handled. */
  tryBeginTap(now: number): boolean {
    if (this.tapBusy(now)) {
      return false;
    }
    this.tapSince = now;
    return true;
  }

  endTap(): void {
    this.tapSince = 0;
  }

  /** Background work (reading ahead of CHECK) that every run stops first. */
  private background: {stop: () => void; done: Promise<void>} | null = null;

  /** Background work is running: `stop` asks it to end after its current step. */
  runInBackground(stop: () => void, done: Promise<void>): void {
    this.background = {stop, done};
    const clear = () => {
      if (this.background?.done === done) {
        this.background = null;
      }
    };
    done.then(clear, clear);
  }

  /** Stops background work and waits for it to end (at most one step). */
  async quiet(): Promise<void> {
    const b = this.background;
    if (b) {
      b.stop();
      await b.done.catch(() => undefined);
    }
  }
}
