import { hex } from '../hex';
import { addJob, doomed, nextJob, workJob } from '../jobs';
import { WATER, cellAt, itemAt, placeItem, placePath, stageOf } from '../map';
import { deserializeMap, serializeMap } from '../serialize';
import { grassField } from '../starter';
import { nextSite } from '../../state/building';
import { initialState, reducer } from '../../state/sandbox';

const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe('klussen', () => {
  it('weghalen wacht op de bewoners: eerst gepland, dan pas weg', () => {
    const map = ok(placeItem(grassField(3), 'struweel_els', hex(1, 0))).map;
    let s = initialState(map, true);
    s = reducer(s, { type: 'apply', at: hex(1, 0) });
    s = reducer(s, { type: 'queueRemove' });
    expect(itemAt(s.map, hex(1, 0))).toBeDefined();
    expect(nextJob(s.map)).toEqual({ kind: 'weg', at: hex(1, 0) });
    s = reducer(s, { type: 'workJob', at: hex(1, 0) });
    expect(itemAt(s.map, hex(1, 0))).toBeUndefined();
    expect(s.map.jobs).toBeUndefined();
  });

  it('ongedaan maken annuleert een geplande klus', () => {
    let s = initialState(grassField(2), true);
    s = reducer(s, { type: 'apply', at: hex(1, 0) });
    s = reducer(s, { type: 'queueTile', change: 'water' });
    expect(s.map.jobs).toHaveLength(1);
    s = reducer(s, { type: 'undo' });
    expect(s.map.jobs).toBeUndefined();
  });

  it('een gebouw breken ze fase voor fase af, en bouwen het niet weer op', () => {
    const map = ok(placeItem(grassField(3), 'lindenhuisje', hex(0, 0))).map;
    const house = itemAt(map, hex(0, 0))!;
    let m = ok(addJob(map, { kind: 'weg', at: hex(0, 0) })).map;
    expect(doomed(m, house.id)).toBe(true);
    const start = stageOf(house);
    m = ok(workJob(m, hex(0, 0))).map;
    expect(stageOf(m.items.get(house.id)!)).toBe(start - 1);
    expect(nextSite(m)).toBeUndefined();
    for (let i = 0; i < 10 && m.items.has(house.id); i++) m = ok(workJob(m, hex(0, 0))).map;
    expect(m.items.has(house.id)).toBe(false);
  });

  it('tegelklussen: pad weg, afgraven; een klus die niet meer kan vervalt', () => {
    let m = ok(placePath(grassField(2), hex(1, 0))).map;
    m = ok(addJob(m, { kind: 'tegel', at: hex(1, 0), change: 'pad' })).map;
    m = ok(addJob(m, { kind: 'tegel', at: hex(-1, 0), change: 'water' })).map;
    m = ok(workJob(m, hex(1, 0))).map;
    expect(cellAt(m, hex(1, 0))?.path).toBe(false);
    m = ok(workJob(m, hex(-1, 0))).map;
    expect(cellAt(m, hex(-1, 0))?.terrain).toEqual(WATER);
    expect(nextJob(m)).toBeUndefined();
  });

  it('klussen blijven bewaard', () => {
    let m = ok(placeItem(grassField(3), 'zwerfkeien', hex(2, -1))).map;
    m = ok(addJob(m, { kind: 'weg', at: hex(2, -1) })).map;
    m = ok(addJob(m, { kind: 'tegel', at: hex(0, 1), change: 'water' })).map;
    const back = deserializeMap(serializeMap(m));
    if (!back.ok) throw new Error(back.error);
    expect(back.map.jobs).toEqual(m.jobs);
  });
});
