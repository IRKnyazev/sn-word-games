/**
 * "Is this what you wrote?" before CHECK judges anything (owner's request,
 * M3.4): a single misread letter used to cost a Wordle
 * guess or mark a right Mini answer wrong. The prompt shows only what was
 * read from the owner's ink, never anything about the answer, and its text
 * is never logged.
 */
import type {ProbeContext} from '../probes/context';

export const CHECK_IT = 'Check it';
export const FIX_IT = 'Fix it';

export const NOTHING_CHECKED =
  'Nothing was checked. Rewrite what was misread, then tap CHECK again.';

/** Asks; true only for an explicit "Check it". */
export async function askToConfirm(
  ctx: ProbeContext,
  lines: string[],
): Promise<boolean> {
  const text = [
    'Is this what you wrote?',
    '',
    ...lines,
    '',
    `${CHECK_IT}, or ${FIX_IT} (rewrite the misread letters, then tap CHECK again).`,
  ].join('\n');
  const r = await ctx.sdk.confirm(text, CHECK_IT, FIX_IT);
  if (!r.ok) {
    // The code only: the message could repeat the dialog's text.
    ctx.log.warn('confirm', `dialog failed (${r.code ?? '-'}, ${r.ms} ms)`);
    return false;
  }
  return r.value === true;
}
