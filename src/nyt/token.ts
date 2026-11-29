/**
 * The owner's NYT token (the value of the `NYT-S` cookie), needed to fetch
 * the Mini. Decision of 2026-11-29: it arrives as a text file the owner
 * copies to MyStyle/SupernotePuzzles/nyt-s.txt; the plugin imports it into
 * its private folder once and deletes the shared file.
 *
 * The token is a secret: it is never logged (not even its length), never
 * shown, and only ever sent to nytimes.com.
 */
import {tokenDropPath} from '../sdk/paths';
import type {Files} from '../sdk/types';

/**
 * Cleans what the owner pasted into the file: surrounding space and quotes,
 * a byte-order mark, a leading "NYT-S=" and a trailing ";". Returns null
 * unless what is left could be a cookie value (RFC 6265 characters only,
 * 20 to 4096 of them).
 */
export function cleanToken(raw: string | null | undefined): string | null {
  let t = (raw ?? '').replace(/^﻿/, '').trim();
  // Only the first line counts.
  t = t.split(/\r?\n/)[0].trim();
  t = t.replace(/^nyt-s\s*[=:]\s*/i, '').trim();
  t = t.replace(/;+$/, '').trim();
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) {
    t = t.slice(1, -1);
  }
  // Cookie-octets: printable ASCII except space, " , ; and backslash.
  return /^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]{20,4096}$/.test(t)
    ? t
    : null;
}

export type ImportResult =
  | {status: 'imported'}
  /** Stored, but the shared file couldn't be deleted: tell the owner. */
  | {status: 'imported-file-kept'}
  | {status: 'no-file'}
  /** The file doesn't hold something that looks like a token; left as is. */
  | {status: 'invalid'}
  | {status: 'no-private-folder'}
  /** Couldn't write it into the private folder; the shared file is kept. */
  | {status: 'write-failed'};

export interface TokenStore {
  /** The stored token, or null. */
  load(): Promise<string | null>;
  has(): Promise<boolean>;
  importFromDrop(): Promise<ImportResult>;
  /** Deletes the stored token. True if there was one. */
  forget(): Promise<boolean>;
}

export function fileTokenStore(
  files: Files,
  privateDir: () => Promise<string | null>,
): TokenStore {
  const secretPath = async () => {
    const base = await privateDir();
    return base
      ? {dir: `${base}/secrets`, file: `${base}/secrets/nyt-s`}
      : null;
  };
  const load = async () => {
    const p = await secretPath();
    if (!p || !(await files.exists(p.file))) {
      return null;
    }
    return cleanToken(await files.readUtf8(p.file));
  };
  return {
    load,
    has: async () => (await load()) !== null,
    async importFromDrop() {
      const drop = tokenDropPath(files.externalRoot);
      if (!(await files.exists(drop))) {
        return {status: 'no-file'};
      }
      const token = cleanToken(await files.readUtf8(drop));
      if (!token) {
        return {status: 'invalid'};
      }
      const p = await secretPath();
      if (!p) {
        return {status: 'no-private-folder'};
      }
      try {
        await files.mkdir(p.dir);
        await files.writeUtf8(`${p.file}.tmp`, token);
        await files.move(`${p.file}.tmp`, p.file);
      } catch {
        // Never leave a copy of the token behind in a temporary file.
        await files.remove(`${p.file}.tmp`).catch(() => undefined);
        return {status: 'write-failed'};
      }
      try {
        await files.remove(drop);
      } catch {
        // Checked below.
      }
      return (await files.exists(drop))
        ? {status: 'imported-file-kept'}
        : {status: 'imported'};
    },
    async forget() {
      const p = await secretPath();
      if (!p) {
        return false;
      }
      await files.remove(`${p.file}.tmp`).catch(() => undefined);
      if (!(await files.exists(p.file))) {
        return false;
      }
      await files.remove(p.file);
      return true;
    },
  };
}

/** What to tell the owner after an import. Never includes the token. */
export function importMessage(r: ImportResult): string {
  switch (r.status) {
    case 'imported':
      return 'NYT token imported. The file nyt-s.txt was deleted.';
    case 'imported-file-kept':
      return "NYT token imported, but nyt-s.txt couldn't be deleted. Please delete it from MyStyle/SupernotePuzzles yourself.";
    case 'no-file':
      return 'No token file found. Put your NYT-S value in a file named nyt-s.txt in MyStyle/SupernotePuzzles, then try again.';
    case 'invalid':
      return "nyt-s.txt doesn't look like an NYT-S value (one line, no spaces). The file was left in place.";
    case 'no-private-folder':
      return "The plugin's private folder isn't available, so the token wasn't imported.";
    case 'write-failed':
      return "Couldn't save the token in the plugin's folder; nyt-s.txt was left in place. Try again.";
  }
}
