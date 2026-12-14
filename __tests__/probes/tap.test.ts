import {PUZZLE_ZONES} from '../../src/probes/p4';
import {TapDetector, toolName} from '../../src/probes/tap';

const zones = PUZZLE_ZONES;
const read = zones.find(z => z.id === 'CHECK')!.rect;
const mid = {x: (read.left + read.right) / 2, y: (read.top + read.bottom) / 2};

describe('TapDetector', () => {
  it('reports a finger tap inside a zone', () => {
    const d = new TapDetector(zones);
    expect(d.feed({action: 0, ...mid, toolType: 1})).toBeNull();
    const tap = d.feed({action: 1, x: mid.x + 10, y: mid.y, toolType: 1});
    expect(tap?.zone.id).toBe('CHECK');
    expect(tap?.tool).toBe('finger');
    expect(tap?.moved).toBe(10);
  });

  it('ignores a drag of more than 50 px', () => {
    const d = new TapDetector(zones);
    d.feed({action: 0, ...mid, toolType: 2});
    expect(
      d.feed({action: 1, x: mid.x + 60, y: mid.y, toolType: 2}),
    ).toBeNull();
  });

  it('ignores an up outside the zone it started in', () => {
    const d = new TapDetector(zones);
    d.feed({action: 0, x: read.left + 2, y: mid.y});
    expect(d.feed({action: 1, x: read.left - 10, y: mid.y})).toBeNull();
  });

  it('ignores downs outside every zone, cancels and multi-touch', () => {
    const d = new TapDetector(zones);
    d.feed({action: 0, x: 10, y: 10});
    expect(d.feed({action: 1, x: 10, y: 10})).toBeNull();
    d.feed({action: 0, ...mid});
    d.feed({action: 3, ...mid});
    expect(d.feed({action: 1, ...mid})).toBeNull();
    d.feed({action: 0, ...mid});
    expect(d.feed({action: 1, ...mid, pointerCount: 2})).toBeNull();
  });

  it('an up without a down does nothing', () => {
    expect(new TapDetector(zones).feed({action: 1, ...mid})).toBeNull();
  });

  it('names tools', () => {
    expect([1, 2, 0, undefined].map(toolName)).toEqual([
      'finger',
      'pen',
      'unknown',
      'unknown',
    ]);
  });
});

describe('fine zones: a dot where the owner writes (numbers and clues)', () => {
  const page = {
    id: 'PAGE',
    label: 'page',
    rect: {left: 0, top: 240, right: 1920, bottom: 2270},
  };
  const at = {x: 500, y: 800};
  const detector = () => new TapDetector(zones, [page]);

  it('takes a pen dot, and tracks moves only while one is under way', () => {
    const d = detector();
    expect(d.tracking).toBe(false);
    d.feed({action: 0, ...at, toolType: 2});
    expect(d.tracking).toBe(true);
    d.feed({action: 2, x: at.x + 5, y: at.y + 4, toolType: 2});
    const tap = d.feed({action: 1, x: at.x + 6, y: at.y + 3, toolType: 2});
    expect(tap?.zone.id).toBe('PAGE');
    expect(tap?.tool).toBe('pen');
    expect(d.tracking).toBe(false);
  });

  it('lets writing go: a stroke that strays, even an O that ends where it began', () => {
    const d = detector();
    d.feed({action: 0, ...at, toolType: 2});
    d.feed({action: 2, x: at.x + 30, y: at.y + 20, toolType: 2});
    expect(d.tracking).toBe(false);
    expect(d.feed({action: 1, ...at, toolType: 2})).toBeNull();
  });

  it('allows a pen 12 px and a finger 24 px', () => {
    const d = detector();
    d.feed({action: 0, ...at, toolType: 2});
    expect(d.feed({action: 1, x: at.x + 13, y: at.y, toolType: 2})).toBeNull();
    d.feed({action: 0, ...at, toolType: 2});
    expect(
      d.feed({action: 1, x: at.x + 12, y: at.y, toolType: 2}),
    ).not.toBeNull();
    d.feed({action: 0, ...at, toolType: 1});
    d.feed({action: 2, x: at.x + 20, y: at.y, toolType: 1});
    expect(d.feed({action: 1, x: at.x + 20, y: at.y, toolType: 1})?.tool).toBe(
      'finger',
    );
  });

  it('a button keeps its own 50 px rule, and wins over the page', () => {
    const d = detector();
    d.feed({action: 0, ...mid, toolType: 2});
    expect(d.tracking).toBe(false);
    expect(
      d.feed({action: 1, x: mid.x + 40, y: mid.y, toolType: 2})?.zone.id,
    ).toBe('CHECK');
  });
});
