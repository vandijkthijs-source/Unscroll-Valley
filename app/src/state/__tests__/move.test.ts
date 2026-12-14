import { hex, hexKey } from '../../core/hex';
import { WATER, cellAt, placePath, setTerrain } from '../../core/map';
import { tileChanges } from '../../ui/TileBar';
import { grassField } from '../../core/starter';
import { removeCost, tileCost } from '../energy';
import { SandboxState, initialState, reducer, Action } from '../sandbox';

const run = (s: SandboxState, ...actions: Action[]) => actions.reduce(reducer, s);

function withHouse() {
  let s = initialState(grassField(4), true);
  s = run(s, { type: 'tool', tool: { kind: 'item', type: 'houtstapel' } }, { type: 'apply', at: hex(0, 0) });
  return run(s, { type: 'tool', tool: { kind: 'kijk' } });
}

describe('verplaatsen', () => {
  it('pakt een item op en zet het elders neer, met hetzelfde id', () => {
    let s = withHouse();
    const id = [...s.map.items.keys()][0];
    s = run(s, { type: 'apply', at: hex(0, 0) }, { type: 'startMove' });
    expect(s.tool).toMatchObject({ kind: 'verplaats', id });
    s = run(s, { type: 'apply', at: hex(2, -1) });
    expect(hexKey(s.map.items.get(id)!.anchor)).toBe(hexKey(hex(2, -1)));
    expect(s.tool.kind).toBe('kijk');
    expect(s.selected).toBe(id);
    // ongedaan maken zet hem terug
    s = run(s, { type: 'undo' });
    expect(hexKey(s.map.items.get(id)!.anchor)).toBe(hexKey(hex(0, 0)));
  });

  it('op dezelfde plek loslaten stopt zonder wijziging; een bezette plek geeft een melding', () => {
    let s = withHouse();
    s = run(s, { type: 'apply', at: hex(0, 0) }, { type: 'startMove' });
    const before = s.map;
    const same = run(s, { type: 'apply', at: hex(0, 0) });
    expect(same.map).toBe(before);
    expect(same.tool.kind).toBe('kijk');
    const off = run(s, { type: 'apply', at: hex(9, 9) });
    expect(off.message?.kind).toBe('fout');
    expect(off.tool.kind).toBe('verplaats');
  });
});

describe('lege tegel aantikken', () => {
  it('selecteert de tegel; nog eens tikken laat los', () => {
    let s = initialState(grassField(2), true);
    s = run(s, { type: 'apply', at: hex(1, 0) });
    expect(s.tile).toEqual(hex(1, 0));
    s = run(s, { type: 'apply', at: hex(1, 0) });
    expect(s.tile).toBeNull();
  });

  it('pad weghalen, afgraven tot water en weer dempen', () => {
    const base = placePath(grassField(2), hex(1, 0));
    if (!base.ok) throw new Error(base.reason);
    let s = run(initialState(base.map, true), { type: 'apply', at: hex(1, 0) });
    s = run(s, { type: 'changeTile', change: 'pad' });
    expect(cellAt(s.map, hex(1, 0))?.path).toBe(false);
    s = run(s, { type: 'changeTile', change: 'water' });
    expect(cellAt(s.map, hex(1, 0))?.terrain).toEqual(WATER);
    s = run(s, { type: 'changeTile', change: 'gras' });
    expect(cellAt(s.map, hex(1, 0))?.terrain.kind).toBe('gras');
    expect(s.past).toHaveLength(3);
  });

  it('weghalen kost focustijd: een kwart van bouwen, minstens 10 minuten', () => {
    expect(removeCost('lindenhuisje')).toBe(150);
    expect(removeCost('veldbloemen')).toBe(10);
    expect(tileCost('pad')).toBe(10);
    expect(tileCost('water')).toBe(30);
  });

  it('in het spel kan water niet gedempt worden en heeft het geen tegelknoppen', () => {
    const wet = setTerrain(grassField(2), hex(1, 0), WATER);
    if (!wet.ok) throw new Error(wet.reason);
    expect(tileChanges(wet.map, hex(1, 0), true)).toEqual([]);
    let s = run(initialState(wet.map, true), { type: 'apply', at: hex(1, 0) });
    s = run(s, { type: 'queueTile', change: 'gras' });
    expect(s.map.jobs).toBeUndefined();
    expect(cellAt(s.map, hex(1, 0))?.terrain).toEqual(WATER);
    expect(s.message).not.toBeNull();
  });
});
