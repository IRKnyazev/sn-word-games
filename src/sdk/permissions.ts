import type {Logger} from '../diag/logger';
import {describe, type Res} from './result';
import type {Permission, Sdk} from './types';

/** hasPermission: 0 no, 1 this time, 2 always. requestPermission: -1 dismissed, 0 refused, 1, 2. */
export function isGranted(code: number | undefined): boolean {
  return code === 1 || code === 2;
}

/**
 * One prompt per permission at a time: opening Puzzles asks while a menu
 * action may ask too; a second request could be refused (review, M3.5).
 */
const asking = new Map<string, Promise<Res<number>>>();

/**
 * Checks a permission and asks for it if needed. If the firmware has no
 * permission API (older builds), the call fails and we carry on as granted.
 */
export async function ensurePermission(
  sdk: Sdk,
  permission: Permission,
  why: string,
  log: Logger,
  ask = true,
): Promise<boolean> {
  const has = await sdk.hasPermission(permission);
  if (has.ok && isGranted(has.value)) {
    return true;
  }
  if (!has.ok) {
    log.warn(
      'perm',
      `hasPermission(${permission}) ${describe(has)}; assuming granted`,
    );
    return true;
  }
  if (!ask) {
    // From a page button the prompt can't show until the Puzzles view
    // opens (M3.2 device log: CHECK waited 2.5 minutes after an update).
    log.info('perm', `${permission} not granted; not asking from the page`);
    return false;
  }
  let pending = asking.get(permission);
  if (!pending) {
    pending = sdk
      .requestPermission(permission, why)
      .finally(() => asking.delete(permission));
    asking.set(permission, pending);
  }
  const req = await pending;
  const granted = req.ok && isGranted(req.value);
  log.info(
    'perm',
    `requestPermission(${permission}) → ${req.ok ? req.value : describe(req)}`,
    {
      granted,
    },
  );
  return granted;
}
