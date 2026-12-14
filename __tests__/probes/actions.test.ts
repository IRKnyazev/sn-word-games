import {earlierActions, menuActions, runAction} from '../../src/probes/actions';
import {startupLine} from '../../src/probes/env';
import {fakeSdk, testContext} from '../helpers/fakes';

describe('menu actions', () => {
  const actions = menuActions();

  it('offers Play only: no test screens, no sample Mini, no token setup', () => {
    const ids = actions.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...new Set(actions.map(a => a.section))]).toEqual(['Play']);
    expect(actions.map(a => a.label)).toEqual([
      "Today's Mini",
      "Today's Midi",
      "Today's Crossword",
      "Today's Wordle",
      "Today's Minute Cryptic",
      'Open puzzles folder',
    ]);
  });

  it("offers another day's Mini, Midi, Crossword and Wordle (owner, 2026-12-13)", () => {
    const earlier = earlierActions('2026-12-11');
    expect(earlier.map(a => [a.id, a.section, a.label])).toEqual([
      ['earlier-mini', 'Another day', 'Mini'],
      ['earlier-midi', 'Another day', 'Midi'],
      ['earlier-crossword', 'Another day', 'Crossword'],
      ['earlier-wordle', 'Another day', 'Wordle'],
    ]);
  });

  it("doesn't close the view when another action is running", async () => {
    const sdk = fakeSdk();
    const ctx = testContext(sdk);
    ctx.state.tryBegin("Today's Mini", ctx.now());
    const r = await runAction(ctx, actions.find(a => a.id === 'folder')!);
    expect(r.ok).toBe(false);
    expect(r.summary).toMatch(/Busy with Today's Mini/);
    expect(sdk.closePluginView).not.toHaveBeenCalled();
  });
});

describe('startupLine', () => {
  it('names the SDK and the firmware', () => {
    expect(startupLine('0.2.3')).toMatch(
      /sn-plugin-lib 0\.2\.3 · firmware Chauvet 3\.31\.45 \(user-reported\)/,
    );
  });
});
