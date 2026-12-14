import { hex, hexKey, neighbor } from '../hex';
import { itemAt, placeItem, stageOf, cellAt } from '../map';
import { START_PROGRESS, deserializeProgress, forecast, liveWork, queueMinutes, serializeProgress, settle, startRound, stopRound } from '../rest';
import { BALANS, Blueprint, addBlueprint, blueprintFor, crews, moveForward, plannedMap, removeBlueprint, stageForWork, villagers, work, capacity, fill } from '../tasks';
import { field, okMap, withPiles } from './helpers';

const MIN = 60_000;
const fire = hex(0, 0);
const camp = () => okMap(placeItem(withPiles(field(3), [hex(3, -3), hex(-3, 3)]), 'kampvuur', fire));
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
    expect(res.wood).toBe(BALANS.weghalen.boom.oogst);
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

describe('grond en alle soorten', () => {
  it('legt water op gras en nieuw gras aan de rand, niet midden in het niets', () => {
    const map = camp();
    const water = blueprintFor({ kind: 'grond', ground: 'water' }, hex(-2, 1), 0, 'w', map);
    const edge = blueprintFor({ kind: 'grond', ground: 'gras' }, hex(4, 0), 0, 'g', map);
    const far = blueprintFor({ kind: 'grond', ground: 'gras' }, hex(9, 0), 0, 'f', map);
    expect(addBlueprint(map, [], far)).toEqual({ reason: 'Leg grond aan de rand.' });
    expect(addBlueprint(map, [], blueprintFor({ kind: 'grond', ground: 'gras' }, hex(-2, 1), 0, 'x', map))).toEqual({ reason: 'Hier is al gras.' });
    const res = work(map, 0, [water, edge], 30);
    expect(res.completed.map((d) => d.bp.id)).toEqual(['w', 'g']);
    expect(cellAt(res.map, hex(-2, 1))?.terrain.kind).toBe('water');
    expect(cellAt(res.map, hex(4, 0))?.terrain.kind).toBe('gras');
  });

  it('plant elke natuursoort en bouwt elk gebouw', () => {
    const map = camp();
    const keien = blueprintFor({ kind: 'planten', type: 'zwerfkeien' }, hex(-2, 1), 0, 'k', map);
    expect(keien.type).toBe('zwerfkeien');
    const molen = blueprintFor({ kind: 'bouwen', type: 'molen' }, hex(-2, -1), 0, 'm', map);
    const res = work(map, 30, [keien, molen], 60);
    expect(itemAt(res.map, hex(-2, 1))?.type).toBe('zwerfkeien');
    expect(res.completed.map((d) => d.bp.id)).toContain('m');
  });
});

describe('opslag', () => {
  it('het vuur houdt 10 hout, elke stapel 30; meer gaat verloren', () => {
    const bare = okMap(placeItem(field(3), 'kampvuur', fire));
    expect(capacity(bare)).toBe(10);
    // drie lindes kappen = 15 hout
    let trees = bare;
    for (const h of [hex(2, 0), hex(2, -1), hex(1, 1)]) trees = okMap(placeItem(trees, 'linde', h));
    const chops = [chop('a', 2, 0), chop('b', 2, -1), chop('c', 1, 1)];
    expect(work(trees, 0, chops, 30).wood).toBe(10);
    const piles = withPiles(trees, [hex(3, -3)]);
    expect(capacity(piles)).toBe(40);
    expect(work(piles, 0, chops, 30).wood).toBe(15);
    // eerst het vuur vol, dan de stapel
    const f = fill(piles, 25);
    expect([...f.values()]).toEqual([{ wood: 10, cap: 10 }, { wood: 15, cap: 30 }]);
  });
});

describe('weghalen en paden', () => {
  it('haalt struiken, bloemen, keien en stronken weg; alleen bomen en struiken geven hout', () => {
    let map = camp();
    map = okMap(placeItem(map, 'struweel_els', hex(2, 0)));
    map = okMap(placeItem(map, 'zwerfkeien', hex(2, -1)));
    const q = [
      blueprintFor({ kind: 'kappen' }, hex(2, 0), 0, 'a', map),
      blueprintFor({ kind: 'kappen' }, hex(2, -1), 0, 'b', map),
    ];
    expect(q.map((b) => b.type)).toEqual(['struweel_els', 'zwerfkeien']);
    // 4 + 6 werk = 5 minuten voor één ploeg
    const res = work(map, 0, q, 5);
    expect(res.completed).toHaveLength(2);
    expect(itemAt(res.map, hex(2, 0))).toBeUndefined();
    expect(itemAt(res.map, hex(2, -1))).toBeUndefined();
    expect(res.wood).toBe(BALANS.weghalen.struweel_els.oogst);
  });

  it('een stronk kun je ook weghalen; het kampvuur niet', () => {
    let map = okMap(placeItem(camp(), 'linde', hex(2, 0)));
    map = work(map, 0, [chop('a', 2, 0)], 5).map;
    expect(cellAt(map, hex(2, 0))?.stump).toBeDefined();
    const stump = blueprintFor({ kind: 'kappen' }, hex(2, 0), 0, 'b', map);
    expect(stump.type).toBeUndefined();
    expect('queue' in addBlueprint(map, [], stump)).toBe(true);
    expect(cellAt(work(map, 0, [stump], 2).map, hex(2, 0))?.stump).toBeUndefined();
    expect('reason' in addBlueprint(map, [], blueprintFor({ kind: 'kappen' }, fire, 0, 'c', map))).toBe(true);
  });

  it('paden: op gras, niet dubbel, ook na weghalen van een struik', () => {
    let map = okMap(placeItem(camp(), 'veldbloemen', hex(2, 0)));
    const p1 = blueprintFor({ kind: 'pad' }, hex(-1, 1), 0, 'p1', map);
    const res = work(map, 0, [p1], 2);
    expect(cellAt(res.map, hex(-1, 1))?.path).toBeTruthy();
    expect('reason' in addBlueprint(res.map, [], blueprintFor({ kind: 'pad' }, hex(-1, 1), 0, 'p2', res.map))).toBe(true);
    const clear = [blueprintFor({ kind: 'kappen' }, hex(2, 0), 0, 'k', map)];
    expect('queue' in addBlueprint(map, clear, blueprintFor({ kind: 'pad' }, hex(2, 0), 0, 'p3', map))).toBe(true);
  });
});

describe('rustronde met schaduwen', () => {
  const withTrees = () => {
    let map = camp();
    for (const h of [hex(2, 0), hex(2, -1)]) map = okMap(placeItem(map, 'linde', h));
    return map;
  };

  it('afronden: taken af, hout erbij, rij korter; zonder taak spaart de ploeg energie', () => {
    const map = withTrees();
    const p = { ...START_PROGRESS, blueprints: [chop('a', 2, 0)], nextBlueprint: 2 };
    const r = settle(startRound(p, 0, 15), map, 15 * MIN);
    expect(r.progress.blueprints).toEqual([]);
    // 5 min kappen = 5 hout; focustijd telt los daarvan volledig: 15 minuten erbij
    expect(r.progress.wood).toBe(5);
    expect(r.progress.energy).toBe(15);
    expect(r.progress.result).toMatchObject({ energy: 15, wood: 5, stored: 15, completed: [{ kind: 'kappen', type: 'linde' }] });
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
    expect(f.energy).toBe(25);
    expect(f.completed.map((d) => d.minute)).toEqual([5]);
    expect(f.wood).toBe(5);
    expect(f.stored).toBe(25);
  });

  it('opgespaarde energie maakt taken de volgende ronde meteen af', () => {
    const map = withTrees();
    const p = { ...START_PROGRESS, energy: 25, blueprints: [chop('a', 2, 0), chop('b', 2, -1)] };
    // 20 werk aan kappen: de energie doet alles in de eerste minuut, daarna sparen ze weer
    const f = forecast(p, map, 5);
    expect(f.completed.map((d) => d.minute)).toEqual([1, 1]);
    expect(queueMinutes(p, map)).toBe(1);
    const r = settle(startRound(p, 0, 5), map, 5 * MIN);
    expect(r.progress.blueprints).toEqual([]);
    // focustijd telt precies: 25 gespaard + 5 gefocust
    expect(r.progress.energy).toBe(25 + 5);
    expect(deserializeProgress(serializeProgress(r.progress)).energy).toBe(r.progress.energy);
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
