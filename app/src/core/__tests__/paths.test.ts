import { connects, pathMask } from '../autotile';
import { Dir, hex, Hex, neighbor, opposite } from '../hex';
import { nextJob, plannedPaths } from '../jobs';
import { WATER, connectorsOf, placeItem, placePath, setTerrain } from '../map';
import { cut, dirTo, hexLine } from '../paths';
import { deserializeMap, serializeMap } from '../serialize';
import { grassField } from '../starter';
import { SandboxState, initialState, pathPlan, reducer, Action } from '../../state/sandbox';

const run = (s: SandboxState, ...a: Action[]) => a.reduce(reducer, s);
/** Alle klussen uitvoeren, zoals de bewoners doen. */
function work(s: SandboxState): SandboxState {
  for (let job = nextJob(s.map); job; job = nextJob(s.map)) s = reducer(s, { type: 'workJob', at: job.at });
  return s;
}
const linked = (s: SandboxState, a: Hex, b: Hex) => connects(s.map, a, dirTo(a, b)!);

describe('paden met eigen verbindingen', () => {
  it('een keten tik voor tik: alleen opeenvolgende tegels zijn verbonden', () => {
    let s = initialState(grassField(4), true);
    s = run(s, { type: 'apply', at: hex(0, 0) }, { type: 'startPath' });
    expect(s.tool).toEqual({ kind: 'padleg', from: hex(0, 0) });
    // één stuk per tik: daarna rondkijken met de eindtegel aangetikt, en via Verder door
    s = run(s, { type: 'apply', at: hex(1, 0) });
    expect(s.tool.kind).toBe('kijk');
    expect(s.tile).toEqual(hex(1, 0));
    s = run(s, { type: 'startPath' }, { type: 'apply', at: hex(1, 1) }, { type: 'startPath' }, { type: 'apply', at: hex(0, 1) });
    // nog niets gelegd: het zijn klussen
    expect(s.map.cells.get('0,0')?.path).toBe(false);
    s = work(s);
    expect(linked(s, hex(0, 0), hex(1, 0))).toBe(true);
    expect(linked(s, hex(1, 0), hex(1, 1))).toBe(true);
    expect(linked(s, hex(1, 1), hex(0, 1))).toBe(true);
    // (0,1) ligt naast (0,0), maar is er niet aan gelegd: geen ongewenste afslag
    expect(linked(s, hex(0, 1), hex(0, 0))).toBe(false);
  });

  it('een verre tegel aantikken legt een rechte lijn', () => {
    const line = hexLine(hex(0, 0), hex(3, 0));
    expect(line).toEqual([hex(1, 0), hex(2, 0), hex(3, 0)]);
    const s = run(initialState(grassField(4), true), { type: 'apply', at: hex(0, 0) }, { type: 'startPath' }, { type: 'apply', at: hex(3, 0) });
    expect(s.map.jobs).toHaveLength(4);
  });

  it('een pad naar een deur sluit aan; zonder deur aan die kant niet', () => {
    const placed = placeItem(grassField(4), 'sprokkelhut', hex(0, 0), 0);
    if (!placed.ok) throw new Error();
    const hut = [...placed.map.items.values()][0];
    const door = connectorsOf(hut)[0];
    const front = neighbor(hut.anchor, door);
    const start = neighbor(front, door);
    let s = run(initialState(placed.map, true), { type: 'apply', at: start }, { type: 'startPath' }, { type: 'apply', at: hut.anchor });
    s = work(s);
    expect(connects(s.map, front, opposite(door))).toBe(true);
    // een losse padtegel naast het huis (niet voor de deur) sluit niet vanzelf aan
    const side = neighbor(hut.anchor, ((door + 2) % 6) as Dir);
    const t = run(initialState(placed.map, true), { type: 'apply', at: side }, { type: 'startPath' });
    expect(pathPlan(t.map, side, hut.anchor)).toHaveProperty('reason');
  });

  it('een gebouw zet je één keer neer; daarna rondkijken', () => {
    let s = run(initialState(grassField(3), true), { type: 'tool', tool: { kind: 'item', type: 'houtstapel' } }, { type: 'apply', at: hex(0, 0) }, { type: 'endPlacing' });
    expect(s.tool.kind).toBe('kijk');
    expect(s.selected).toBeTruthy();
    s = run(s, { type: 'apply', at: hex(2, 0) });
    expect(s.map.items.size).toBe(1);
  });

  it('niet over water; tik op een gebouw stopt ervoor', () => {
    const water = setTerrain(grassField(4), hex(1, 0), WATER);
    if (!water.ok) throw new Error();
    expect(pathPlan(water.map, hex(0, 0), hex(2, 0))).toHaveProperty('reason');
  });

  it('knippen, ook bij een oud pad dat overal aansluit', () => {
    let m = grassField(3);
    for (const h of [hex(0, 0), hex(1, 0), hex(0, 1)]) {
      const r = placePath(m, h);
      if (!r.ok) throw new Error();
      m = r.map;
    }
    expect(connects(m, hex(0, 1), dirTo(hex(0, 1), hex(1, 0))!)).toBe(true);
    m = cut(m, hex(0, 1), hex(1, 0));
    expect(connects(m, hex(0, 1), dirTo(hex(0, 1), hex(1, 0))!)).toBe(false);
    expect(connects(m, hex(0, 0), dirTo(hex(0, 0), hex(1, 0))!)).toBe(true);
    // via het spel
    let s = run(initialState(m, true), { type: 'apply', at: hex(0, 0) }, { type: 'startCut' }, { type: 'apply', at: hex(1, 0) });
    // gepland: de bewoners knippen hem door
    expect(linked(s, hex(0, 0), hex(1, 0))).toBe(true);
    expect(s.map.jobs).toEqual([{ kind: 'knip', at: hex(0, 0), to: hex(1, 0) }]);
    const back = deserializeMap(serializeMap(s.map));
    expect(back.ok && back.map.jobs).toEqual(s.map.jobs);
    s = work(s);
    expect(linked(s, hex(0, 0), hex(1, 0))).toBe(false);
    expect(s.tool.kind).toBe('kijk');
    // een doorgeknipte verbinding blijft na opslaan en laden weg
    const saved = deserializeMap(serializeMap(s.map));
    expect(saved.ok && connects(saved.map, hex(0, 0), dirTo(hex(0, 0), hex(1, 0))!)).toBe(false);
  });

  it('verbindingen en padklussen blijven bewaard', () => {
    let s = run(initialState(grassField(4), true), { type: 'apply', at: hex(0, 0) }, { type: 'startPath' }, { type: 'apply', at: hex(2, 0) });
    s = reducer(s, { type: 'workJob', at: hex(0, 0) });
    s = reducer(s, { type: 'workJob', at: hex(1, 0) });
    const back = deserializeMap(serializeMap(s.map));
    if (!back.ok) throw new Error(back.error);
    expect(back.map.jobs).toEqual(s.map.jobs);
    expect(pathMask(back.map, hex(0, 0))).toBe(pathMask(s.map, hex(0, 0)));
    expect(back.map.cells.get('1,0')?.links).toBe(s.map.cells.get('1,0')?.links);
  });

  it('verlengen over een geplande of bestaande tegel heen houdt alle verbindingen', () => {
    let s = initialState(grassField(4), true);
    s = run(s, { type: 'apply', at: hex(0, 0) }, { type: 'startPath' }, { type: 'apply', at: hex(1, 0) },
      { type: 'startPath' }, { type: 'apply', at: hex(1, 1) }, { type: 'startPath' }, { type: 'apply', at: hex(0, 1) });
    // de lus sluiten terwijl alles nog klus is: (0,1) -> (0,0)
    s = run(s, { type: 'startPath' }, { type: 'apply', at: hex(0, 0) });
    const planned = plannedPaths(s.map).map;
    expect(connects(planned, hex(0, 1), dirTo(hex(0, 1), hex(0, 0))!)).toBe(true);
    s = work(s);
    expect(linked(s, hex(0, 1), hex(0, 0))).toBe(true);
    expect(linked(s, hex(0, 0), hex(0, 1))).toBe(true);
    // en over een al gelegd stuk heen verlengen: (1,0) -> (3,0) via (2,0), dan terug naar (1,0)
    s = run(s, { type: 'apply', at: hex(1, 0) }, { type: 'startPath' }, { type: 'apply', at: hex(3, 0) });
    s = work(s);
    expect(linked(s, hex(1, 0), hex(2, 0))).toBe(true);
    expect(linked(s, hex(2, 0), hex(3, 0))).toBe(true);
    expect(s.map.jobs).toBeUndefined();
  });
});

describe('meerdere paden tegelijk', () => {
  const a = hex(0, 0), b = hex(1, 0), c = hex(2, 0);
  const line = () => run(initialState(grassField(4), true),
    { type: 'apply', at: a }, { type: 'startPath' }, { type: 'apply', at: c });

  it('rekent overlappende tegels één keer en bewaart de werkvolgorde', () => {
    const s = line();
    const more = reducer(s, { type: 'startPath' });
    expect(more.map).toBe(s.map);
    expect(pathPlan(more.map, c, hex(-1, 0))).toMatchObject({ newTiles: 1, jobs: [{ at: hex(-1, 0), from: a }] });
    const overlap = reducer(more, { type: 'apply', at: a });
    expect(overlap.map).toBe(s.map);
    expect(overlap.tile).toBeNull();
    const built = work(overlap);
    expect(pathPlan(built.map, a, c)).toMatchObject({ newTiles: 0, jobs: [] });
  });

  it('houdt beide deuraansluitingen op één geplande tegel na opslaan', () => {
    const left = placeItem(grassField(3), 'houtstapel', a, 0);
    if (!left.ok) throw new Error(left.reason);
    const right = placeItem(left.map, 'houtstapel', c, 0);
    if (!right.ok) throw new Error(right.reason);
    const s = run(initialState(right.map, true),
      { type: 'apply', at: b }, { type: 'startPath' }, { type: 'apply', at: a },
      { type: 'apply', at: b }, { type: 'startPath' }, { type: 'apply', at: c });
    const saved = deserializeMap(serializeMap(s.map));
    if (!saved.ok) throw new Error(saved.error);
    const built = work(initialState(saved.map, true));
    expect(linked(built, b, a)).toBe(true);
    expect(linked(built, b, c)).toBe(true);
    expect(built.map.jobs).toBeUndefined();
  });

  it('wist de eindring na oplevering of herstel, maar laat een andere selectie staan', () => {
    const s = line();
    expect(s.tile).toEqual(c);
    expect(work(s).tile).toBeNull();
    expect(work(reducer(s, { type: 'apply', at: hex(0, 1) })).tile).toEqual(hex(0, 1));
    const undo = run(s, { type: 'startPath' }, { type: 'undo' });
    expect(undo.tool.kind).toBe('kijk');
    expect(undo.tile).toBeNull();
    expect(reducer(s, { type: 'replaceMap', map: grassField(2) }).tile).toBeNull();
  });

  it('houdt een geplande tegel vrij en werkt een kruising met vier armen af', () => {
    const s = line();
    expect(placeItem(s.map, 'sprokkelhut', b, 0).ok).toBe(false);
    const start = hex(1, -1), end = hex(1, 1);
    const crossing = run(s, { type: 'apply', at: start }, { type: 'startPath' }, { type: 'apply', at: end });
    const built = work(crossing);
    for (const h of [a, c, start, end]) expect(linked(built, b, h)).toBe(true);
    expect(built.map.jobs).toBeUndefined();
  });
});

it('laat geen gele eindselectie achter als de laatste verbinding al af is', () => {
  const a = hex(0, 0), b = hex(1, 0), c = hex(2, 0);
  const old = work(run(initialState(grassField(3), true), { type: 'apply', at: b },
    { type: 'startPath' }, { type: 'apply', at: c }));
  const more = run(old, { type: 'apply', at: a }, { type: 'startPath' }, { type: 'apply', at: c });
  expect(more.tile).toBeNull();
  const built = work(more);
  expect(linked(built, a, b) && linked(built, b, c)).toBe(true);
});
