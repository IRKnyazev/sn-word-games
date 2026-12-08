import {
  fileKind,
  gameNoteOf,
  gameNotePath,
  isProbeNotePath,
  localDate,
  logFile,
  oldGameNotePath,
  probeNoteName,
  probeNotePath,
  shownFolder,
  templatePath,
} from '../../src/sdk/paths';

describe('paths', () => {
  const d = new Date(2026, 10, 7, 9, 5, 3);

  it('names probe notes by local time', () => {
    expect(probeNoteName(d)).toBe('Probe 2026-11-07 090503.note');
    expect(probeNotePath(d)).toBe(
      '/storage/emulated/0/Note/SupernotePuzzles/Probe 2026-11-07 090503.note',
    );
  });

  it('recognises probe notes only in our folder', () => {
    expect(isProbeNotePath(probeNotePath(d))).toBe(true);
    expect(isProbeNotePath('/sdcard/Note/SupernotePuzzles/Probe x.note')).toBe(
      true,
    );
    expect(isProbeNotePath('/storage/emulated/0/Note/Other/Probe x.note')).toBe(
      false,
    );
    expect(
      isProbeNotePath('/storage/emulated/0/Note/SupernotePuzzles/Mini.note'),
    ).toBe(false);
    expect(
      isProbeNotePath('/storage/emulated/0/Note/SupernotePuzzles/Probe x.pdf'),
    ).toBe(false);
    expect(isProbeNotePath(null)).toBe(false);
    expect(isProbeNotePath('')).toBe(false);
  });

  it('puts templates under MyStyle and the log under Document', () => {
    expect(templatePath('p1-letters', 'abc')).toBe(
      '/storage/emulated/0/MyStyle/SupernotePuzzles/p1-letters-abc.png',
    );
    expect(logFile()).toBe(
      '/storage/emulated/0/Document/SupernotePuzzles/log.txt',
    );
  });

  it('formats the local date for feed URLs', () => {
    expect(localDate(d)).toBe('2026-11-07');
  });
});

describe('game notes', () => {
  const ROOT = '/storage/emulated/0';

  it('puts each game in its day folder under Document/Games', () => {
    expect(gameNotePath('Minute Cryptic', '2026-12-08', ROOT)).toBe(
      `${ROOT}/Document/Games/2026-12-08/Minute Cryptic.note`,
    );
    expect(shownFolder(gameNotePath('Mini', '2026-12-08', ROOT), ROOT)).toBe(
      'Document/Games/2026-12-08',
    );
    expect(shownFolder('/elsewhere/x.note', ROOT)).toBe('/elsewhere');
  });

  it('knows a game note from its path, in a day folder or the old folder', () => {
    for (const game of ['Mini', 'Midi', 'Wordle', 'Minute Cryptic'] as const) {
      expect(gameNoteOf(gameNotePath(game, '2026-12-08', ROOT))).toEqual({
        game,
        key: '2026-12-08',
        old: false,
      });
    }
    expect(gameNoteOf(oldGameNotePath('Midi', 'nyt-midi-2026-11-29'))).toEqual({
      game: 'Midi',
      key: 'nyt-midi-2026-11-29',
      old: true,
    });
    expect(gameNoteOf(oldGameNotePath('Wordle', '2026-11-29'))).toEqual({
      game: 'Wordle',
      key: '2026-11-29',
      old: true,
    });
    // Another storage root (the SD card) and any letter case.
    expect(gameNoteOf('/sdcard/document/games/2026-12-08/mini.note')).toEqual({
      game: 'Mini',
      key: '2026-12-08',
      old: false,
    });
  });

  it('is not fooled by other notes', () => {
    for (const p of [
      null,
      undefined,
      '',
      `${ROOT}/Document/Games/2026-12-08/Notes.note`,
      `${ROOT}/Document/Games/2026-12-08/Mini.pdf`,
      `${ROOT}/Document/Games/Mini.note`,
      `${ROOT}/Document/Games/2026-12-08/extra/Mini.note`,
      `${ROOT}/Note/Mini - sample-1.note`,
      `${ROOT}/Note/SupernotePuzzles/Probe 2026-11-27 101500.note`,
      // Wordle and Minute Cryptic were always named by date.
      `${ROOT}/Note/SupernotePuzzles/Wordle - sample-1.note`,
      `${ROOT}/Note/SupernotePuzzles/Minute Cryptic - x.note`,
    ]) {
      expect(gameNoteOf(p)).toBeNull();
    }
  });
});

describe('fileKind', () => {
  it('gives only the extension, never the name', () => {
    expect(fileKind('/storage/emulated/0/Document/My Taxes 2026.PDF')).toBe(
      'pdf',
    );
    expect(fileKind('/x/Games/2026-12-08/Mini.note')).toBe('note');
    expect(fileKind('/x/README')).toBe('none');
    expect(fileKind(null)).toBe('none');
  });
});
