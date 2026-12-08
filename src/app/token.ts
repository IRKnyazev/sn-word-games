/**
 * Setup: import the NYT-S token from the file the owner drops in
 * MyStyle/SupernotePuzzles (the file is deleted once read), or forget it.
 * The token stays in plugin-private storage; it is never logged or sent.
 */
import {tokenStore} from '../nyt/feed';
import {importMessage} from '../nyt/token';
import type {ProbeContext} from '../probes/context';

const TAG = 'token';

export async function importToken(ctx: ProbeContext): Promise<string> {
  const r = await tokenStore(ctx).importFromDrop();
  ctx.log.info(TAG, `token import: ${r.status}`);
  return importMessage(r);
}

export async function forgetToken(ctx: ProbeContext): Promise<string> {
  const had = await tokenStore(ctx).forget();
  ctx.log.info(TAG, `token forgotten: ${had}`);
  return had ? 'NYT token deleted.' : 'There was no NYT token stored.';
}
