import { hex, hexKey, neighbor } from '../hex';
import { itemAt, placeItem, stageOf, cellAt } from '../map';
import { START_PROGRESS, deserializeProgress, forecast, liveWork, serializeProgress, settle, startRound, stopRound } from '../rest';
import { BALANS, Blueprint, addBlueprint, blueprintFor, crews, moveForward, plannedMap, removeBlueprint, stageForWork, villagers, work } from '../tasks';
import { field, okMap } from './helpers';

const MIN = 60_000;
const fire = hex(0, 0);
const camp = () => okMap(placeItem(field(3), 'kampvuur', fire));
const house = (id: string, q: number, r: number): Blueprint => ({ id, kind: 'bouwen', type: 'lindenhuisje', q, r, rotation: 0, done: 0 });
const chop = (id: string, q: number, r: number): Blueprint => ({ id, kind: 'kappen', type: 'linde', q, r, rotation: 0, done: 0 });

describe('schaduwen neerzetten', () => {
  it('kan alleen waar het past, ook rekening houdend met eerdere schaduwen', () => {
    const map = camp();
    const one = addBlueprint(map, [], house('b1', 2, 0));
    expect('queue' in one).toBe(true);
    const q = (one as { queue: Blueprint[] }).queue;
    expect(addBlueprint(map, q, house('b2', 2, 0))).toEqual({ reason: 'Hier staat al een schaduw.' });
    expect('reason' in addBlueprint(map, [], house('b3', 0, 0))).toBe(true);
    expect('reason' in addBlueprint(map, [], chop('b4', 1, 1))).toBe(true);
  });

  it('een boom die eerst gekapt wordt maakt plek voor een huisje', () => {
    const map = okMap(placeItem(camp(), 'linde', hex(2, 0)));
    expect('reason' in addBlueprint(map, [], house('b1', 2, 0))).toBe(true);
    const q = [chop('b1', 2, 0)];
    expect('queue' in addBlueprint(map, q, house('b2', 2, 0))).toBe(true);
    expect(itemAt(plannedMap(map, q), hex(2, 0))).toBeUndefined();
  });

  it('kiest de taak bij het gereedschap', () => {
    const map = okMap(placeItem(camp(), 'els', hex(2, 0)));
    expect(blueprintFor({ kind: 'kappen' }, hex(2, 0), 0, 'b1', map)).toMatchObject({ kind: 'kappen', type: 'els' });
    expect(blueprintFor({ kind: 'planten' }, hex(-2, 1), 0, 'b2', map).type).toMatch(/^jonge_/);
  });

  it('weghalen en naar voren schuiven', () => {
    const q = [house('b1', 2, 0), chop('b2', 1, 1), house('b3', -2, 0)];
    expect(moveForward(q, 'b2').map((b) => b.id)).toEqual(['b2', 'b1', 'b3']);
    expect(removeBlueprint(q, 'b1').map((b) => b.id)).toEqual(['b2', 'b3']);
  });
});

describe('uitvoeren', () => {
  it('werk = minuten × bewoners; één ploeg van twee per taak', () => {
    const map = okMap(placeItem(camp(), 'linde', hex(2, 0)));
    expect(villagers(map)).toBe(2);
    expect(crews(map)).toBe(1);
    // 10 werk = 5 minuten voor een ploeg van twee
    const res = work(map, 0, [chop('b1', 2, 0)], 5);
    expect(res.completed.map((d) => [d.bp.id, d.minute])).toEqual([['b1', 5]]);
    expect(res.wood).toBe(BALANS.kappen.oogst);
    expect(itemAt(res.map, hex(2, 0))).toBeUndefined();
    expect(cellAt(res.map, hex(2, 0))?.stump?.type).toBe('linde');
  });

  it('een bouwtaak wacht op hout; kappen eerder in de rij betaalt het huisje', () => {
    let map = camp();
    for (const h of [hex(2, 0), hex(2, -1), hex(1, 1)]) map = okMap(placeItem(map, 'linde', h));
    const q = [house('h', -2, 0), chop('a', 2, 0), chop('b', 2, -1), chop('c', 1, 1)];
    const res = work(map, 0, q, 30);
    // eerst 3× kappen (15 min, 15 hout), dan 30 werk aan het huis (15 min)
    expect(res.completed.map((d) => d.bp.id)).toEqual(['a', 'b', 'c', 'h']);
    expect(res.wood).toBe(0);
    const built = itemAt(res.map, hex(-2, 0))!;
    expect(built.type).toBe('lindenhuisje');
    expect(stageOf(built)).toBe(4);
    expect(crews(res.map)).toBe(2);
  });

  it('een half huis staat als bouwplek in zijn fase en onthoudt het werk', () => {
    const res = work(camp(), 20, [house('h', -2, 0)], 5);
    const site = itemAt(res.map, hex(-2, 0))!;
    expect(stageOf(site)).toBe(2);
    expect(res.wood).toBe(5);
    expect(res.queue[0]).toMatchObject({ id: 'h', done: 10, site: site.id });
    const more = work(res.map, res.wood, res.queue, 10);
    expect(stageOf(itemAt(more.map, hex(-2, 0))!)).toBe(4);
  });

  it('meer ploegen werken tegelijk aan verschillende schaduwen', () => {
    let map = okMap(placeItem(camp(), 'lindenhuisje', hex(-2, 0)));
    for (const h of [hex(2, 0), hex(2, -1)]) map = okMap(placeItem(map, 'linde', h));
    expect(crews(map)).toBe(2);
    const res = work(map, 0, [chop('a', 2, 0), chop('b', 2, -1)], 5);
    expect(res.completed.map((d) => d.minute)).toEqual([5, 5]);
  });

  it('bouwfase volgt het werk', () => {
    expect([0, 1, 7, 8, 22, 23, 30].map((w) => stageForWork('lindenhuisje', w, 30))).toEqual([0, 1, 1, 2, 2, 3, 4]);
  });
});

describe('rustronde met schaduwen', () => {
  const withTrees = () => {
    let map = camp();
    for (const h of [hex(2, 0), hex(2, -1)]) map = okMap(placeItem(map, 'linde', h));
    return map;
  };

  it('afronden: taken af, hout erbij, rij korter; zonder rij gaat de ploeg sprokkelen', () => {
    const map = withTrees();
    const p = { ...START_PROGRESS, blueprints: [chop('a', 2, 0)], nextBlueprint: 2 };
    const r = settle(startRound(p, 0, 15), map, 15 * MIN);
    expect(r.progress.blueprints).toEqual([]);
    // 5 min kappen = 5 hout, 10 min sprokkelen = 10 hout
    expect(r.progress.wood).toBe(15);
    expect(r.progress.result).toMatchObject({ energy: 30, wood: 15, completed: [{ kind: 'kappen', type: 'linde' }] });
    expect(r.progress.result!.cuts![0].anchor).toEqual(hex(2, 0));
  });

  it('vroeg stoppen: wat af is blijft, half werk en sprokkelhout vervallen', () => {
    const map = withTrees();
    const p = startRound({ ...START_PROGRESS, wood: 20, blueprints: [chop('a', 2, 0), house('h', -2, 0)] }, 0, 25);
    const s = stopRound(p, map, 8 * MIN);
    expect(itemAt(s.map, hex(2, 0))).toBeUndefined();
    expect(itemAt(s.map, hex(-2, 0))).toBeUndefined();
    expect(s.progress.wood).toBe(25);
    expect(s.progress.blueprints.map((b) => b.id)).toEqual(['h']);
    expect(s.progress.blueprints[0].done).toBe(0);
    expect(s.progress.result).toMatchObject({ stopped: true });
    expect(s.progress.round).toBeNull();
  });

  it('tijdens het rusten toont de kaart wat er al af is', () => {
    const map = withTrees();
    const p = startRound({ ...START_PROGRESS, blueprints: [chop('a', 2, 0), chop('b', 2, -1)] }, 0, 25);
    const half = liveWork(p, map, 6 * MIN)!;
    expect(itemAt(half.map, hex(2, 0))).toBeUndefined();
    expect(itemAt(half.map, hex(2, -1))).toBeDefined();
    expect(half.assigned).toEqual(['b']);
  });

  it('voorspelling voor de rustcirkel', () => {
    const f = forecast({ ...START_PROGRESS, blueprints: [chop('a', 2, 0)] }, withTrees(), 25);
    expect(f.energy).toBe(50);
    expect(f.completed.map((d) => d.minute)).toEqual([5]);
    expect(f.wood).toBe(25);
  });

  it('schaduwen worden bewaard', () => {
    const p = { ...START_PROGRESS, blueprints: [{ ...house('h', -2, 0), done: 8, site: 'i4' }], nextBlueprint: 3 };
    expect(deserializeProgress(serializeProgress(p))).toEqual(p);
    expect(deserializeProgress('{"wood":3,"project":{"type":"lindenhuisje","q":0,"r":0,"wood":6}}').wood).toBe(9);
  });

  it('stronken verdwijnen na een volgende ronde', () => {
    const map = withTrees();
    const one = settle(startRound({ ...START_PROGRESS, blueprints: [chop('a', 2, 0)] }, 0, 5), map, 5 * MIN);
    expect(cellAt(one.map, hex(2, 0))?.stump).toBeDefined();
    const two = settle(startRound({ ...one.progress, blueprints: [] }, 0, 5), one.map, 5 * MIN);
    expect(cellAt(two.map, hex(2, 0))?.stump).toBeUndefined();
    void hexKey;
    void neighbor;
  });
});
