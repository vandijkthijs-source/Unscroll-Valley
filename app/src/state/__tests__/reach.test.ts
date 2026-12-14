import { hex } from '../../core/hex';
import { WATER, placeItem, setTerrain } from '../../core/map';
import { reachable } from '../../core/reach';
import { grassField } from '../../core/starter';
import { SandboxState, initialState, reducer, Action } from '../sandbox';

const run = (s: SandboxState, ...a: Action[]) => a.reduce(reducer, s);

/** Kampvuur op (0,0) en een rivier over de hele kaart op q = 2. */
function river() {
  let m = grassField(5);
  const fire = placeItem(m, 'kampvuur', hex(0, 0));
  if (!fire.ok) throw new Error(fire.reason);
  m = fire.map;
  for (let r = -5; r <= 5; r++) {
    const w = setTerrain(m, hex(2, r), WATER);
    if (w.ok) m = w.map;
  }
  return m;
}

describe('de andere kant van het water', () => {
  it('tegels voorbij de rivier zijn niet bereikbaar, die ervoor wel', () => {
    const m = river();
    expect(reachable(m, hex(1, 0))).toBe(true);
    expect(reachable(m, hex(2, 0))).toBe(true); // de oever zelf: je kunt er een brug beginnen
    expect(reachable(m, hex(4, 0))).toBe(false);
  });

  it('in het spel kun je daar niets kiezen, neerzetten of weghalen', () => {
    const s0 = { ...initialState(river(), true), bounded: true };
    const tapped = run(s0, { type: 'apply', at: hex(4, 0) });
    expect(tapped.tile).toBeNull();
    expect(tapped.message).not.toBeNull();
    const placing = run(s0, { type: 'tool', tool: { kind: 'item', type: 'houtstapel' } }, { type: 'apply', at: hex(4, 0) });
    expect(placing.map.items.size).toBe(s0.map.items.size);
    expect(placing.message).not.toBeNull();
    // aan deze kant kan het wel
    const ok = run(s0, { type: 'tool', tool: { kind: 'item', type: 'houtstapel' } }, { type: 'apply', at: hex(-1, 0) });
    expect(ok.map.items.size).toBe(s0.map.items.size + 1);
  });

  it('zonder grens (werkbank) kan het overal', () => {
    const s = run(initialState(river(), true), { type: 'apply', at: hex(4, 0) });
    expect(s.tile).toEqual(hex(4, 0));
  });
});
