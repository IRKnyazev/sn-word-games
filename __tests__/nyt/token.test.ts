import {cleanToken, fileTokenStore, importMessage} from '../../src/nyt/token';
import {tokenDropPath} from '../../src/sdk/paths';
import {fakeFiles} from '../helpers/fakes';

// An invented value with the right characters; not a real token.
const TOKEN = '1aBcDeFgHiJkLmNoPqRsTuVwXyZ0123456789.^1^2-_~';
const DROP = tokenDropPath('/storage/emulated/0');
const PRIVATE = '/data/user/0/host/files/plugins/x';
const SECRET = `${PRIVATE}/secrets/nyt-s`;

describe('cleanToken', () => {
  it('keeps a bare value', () => {
    expect(cleanToken(TOKEN)).toBe(TOKEN);
  });

  it('strips space, a BOM, "NYT-S=", quotes, a trailing ";" and extra lines', () => {
    expect(cleanToken(`﻿  NYT-S=${TOKEN};\n`)).toBe(TOKEN);
    expect(cleanToken(`nyt-s: "${TOKEN}"`)).toBe(TOKEN);
    expect(cleanToken(`${TOKEN}\r\nsecond line`)).toBe(TOKEN);
  });

  it('refuses things that are not a cookie value', () => {
    expect(cleanToken('')).toBeNull();
    expect(cleanToken(null)).toBeNull();
    expect(cleanToken('too short')).toBeNull();
    expect(cleanToken(`${TOKEN} with spaces`)).toBeNull();
    expect(cleanToken(`${TOKEN},comma`)).toBeNull();
    expect(cleanToken('x'.repeat(4097))).toBeNull();
  });
});

describe('fileTokenStore', () => {
  const setup = (dropText?: string, dir: string | null = PRIVATE) => {
    const files = fakeFiles();
    if (dropText !== undefined) {
      files.written.set(DROP, dropText);
    }
    return {files, store: fileTokenStore(files, async () => dir)};
  };

  it('imports the file into the private folder and deletes the shared copy', async () => {
    const {files, store} = setup(`NYT-S=${TOKEN}\n`);
    expect(await store.importFromDrop()).toEqual({status: 'imported'});
    expect(files.written.get(SECRET)).toBe(TOKEN);
    expect(files.written.has(DROP)).toBe(false);
    expect(await store.load()).toBe(TOKEN);
    expect(await store.has()).toBe(true);
  });

  it('says when the shared file could not be deleted', async () => {
    const {files, store} = setup(TOKEN);
    (files.remove as jest.Mock).mockImplementation(async () => {
      throw new Error('EACCES');
    });
    expect(await store.importFromDrop()).toEqual({
      status: 'imported-file-kept',
    });
    expect(await store.load()).toBe(TOKEN);
  });

  it('leaves an invalid file alone and stores nothing', async () => {
    const {files, store} = setup('hello world');
    expect(await store.importFromDrop()).toEqual({status: 'invalid'});
    expect(files.written.has(DROP)).toBe(true);
    expect(files.written.has(SECRET)).toBe(false);
    expect(await store.load()).toBeNull();
  });

  it('reports a missing file or a missing private folder', async () => {
    expect(await setup().store.importFromDrop()).toEqual({status: 'no-file'});
    const {files, store} = setup(TOKEN, null);
    expect(await store.importFromDrop()).toEqual({
      status: 'no-private-folder',
    });
    expect(files.written.has(DROP)).toBe(true);
  });

  it('leaves no temporary copy when the private write fails', async () => {
    const {files, store} = setup(TOKEN);
    (files.move as jest.Mock).mockImplementation(async () => {
      throw new Error('ENOSPC');
    });
    expect(await store.importFromDrop()).toEqual({status: 'write-failed'});
    expect(files.written.has(`${SECRET}.tmp`)).toBe(false);
    expect(files.written.has(DROP)).toBe(true);
  });

  it('forget also removes a stray temporary copy', async () => {
    const {files, store} = setup();
    files.written.set(`${SECRET}.tmp`, TOKEN);
    await store.forget();
    expect(files.written.has(`${SECRET}.tmp`)).toBe(false);
  });

  it('forgets the token', async () => {
    const {store} = setup(TOKEN);
    await store.importFromDrop();
    expect(await store.forget()).toBe(true);
    expect(await store.load()).toBeNull();
    expect(await store.forget()).toBe(false);
  });

  it('never puts the token in a message', () => {
    for (const status of [
      'imported',
      'imported-file-kept',
      'no-file',
      'invalid',
      'no-private-folder',
      'write-failed',
    ] as const) {
      expect(importMessage({status})).not.toContain(TOKEN);
    }
  });
});
