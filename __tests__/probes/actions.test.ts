import {menuActions, runAction} from '../../src/probes/actions';
import {startupLine} from '../../src/probes/env';
import {tokenDropPath} from '../../src/sdk/paths';
import {fakeSdk, ok, testContext} from '../helpers/fakes';

describe('menu actions', () => {
  const actions = menuActions();

  it('offers Play and Setup only: no test screens, no sample Mini', () => {
    const ids = actions.map(a => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...new Set(actions.map(a => a.section))]).toEqual([
      'Play',
      'Setup',
    ]);
    expect(actions.map(a => a.label)).toEqual([
      "Today's Mini",
      "Today's Midi",
      "Today's Wordle",
      "Today's Minute Cryptic",
      'CHECK this puzzle',
      'Open puzzles folder',
      'Import NYT token (nyt-s.txt)',
      'Forget NYT token',
    ]);
  });

  it('keeps the menu CHECK dialog out of the log', () => {
    expect(actions.find(a => a.id === 'minicheck')!.logSummary).toBe(false);
  });

  it('closes the view first and reports by dialog for CHECK', async () => {
    const sdk = fakeSdk();
    const ctx = testContext(sdk);
    const check = actions.find(a => a.id === 'minicheck')!;
    const r = await runAction(ctx, check);
    expect(sdk.closePluginView.mock.invocationCallOrder[0]).toBeLessThan(
      sdk.showDialog.mock.invocationCallOrder[0],
    );
    expect(sdk.showDialog).toHaveBeenCalledWith(r.summary, r.ok);
  });

  it("doesn't close the view when another action is running", async () => {
    const sdk = fakeSdk();
    const ctx = testContext(sdk);
    ctx.state.tryBegin("Today's Mini", ctx.now());
    const r = await runAction(ctx, actions.find(a => a.id === 'minicheck')!);
    expect(r.ok).toBe(false);
    expect(r.summary).toMatch(/Busy with Today's Mini/);
    expect(sdk.closePluginView).not.toHaveBeenCalled();
  });

  it('keeps the view open for the token actions', async () => {
    const sdk = fakeSdk();
    await runAction(testContext(sdk), actions.find(a => a.id === 'nytforget')!);
    expect(sdk.closePluginView).not.toHaveBeenCalled();
    expect(sdk.showDialog).not.toHaveBeenCalled();
  });
});

describe('the NYT token', () => {
  // Invented token; not a real one.
  const TOKEN = 'inventedTokenValue0123456789^abc.def';
  const PRIVATE = '/data/user/0/host/files/plugins/x';

  it('imports from the drop file and forgets it, never logging it', async () => {
    const sdk = fakeSdk({getPluginDirPath: async () => ok(PRIVATE)});
    const ctx = testContext(sdk);
    (ctx.files as any).written.set(
      tokenDropPath(ctx.files.externalRoot),
      `NYT-S=${TOKEN}`,
    );
    const imp = actions('nytimport');
    const forget = actions('nytforget');
    expect(await imp.run(ctx)).toMatch(/imported/);
    expect(await forget.run(ctx)).toBe('NYT token deleted.');
    expect(await forget.run(ctx)).toMatch(/no NYT token/);
    expect(ctx.lines().join('\n')).not.toContain(TOKEN);
  });

  function actions(id: string) {
    return menuActions().find(a => a.id === id)!;
  }
});

describe('startupLine', () => {
  it('names the SDK and the firmware', () => {
    expect(startupLine('0.2.3')).toMatch(
      /sn-plugin-lib 0\.2\.3 · firmware Chauvet 3\.31\.45 \(user-reported\)/,
    );
  });
});
