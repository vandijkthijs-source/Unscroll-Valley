import { storeFood } from '../fishing';
import { hex } from '../hex';
import { WATER, placeItem, setTerrain } from '../map';
import {
  applyFood, BEHOEFTEN, START_NEEDS, profileFor, moodFor, beds, fireMinutes, fishStock, fishingStalls, hungerState, passMinutes, storeFish,
  readNeeds, syncPeople, warmthState, workRate,
} from '../needs';
import { START_PROGRESS, deserializeProgress, forecast, serializeProgress, settle, startRound } from '../rest';
import { forestCamp } from '../starter';
import { field, okMap } from './helpers';

const fire = hex(0, 0);
const camp = () => okMap(placeItem(field(4), 'kampvuur', fire));

describe('behoeften', () => {
  it('geeft elke bewoner een naam en volgt het aantal bewoners', () => {
    expect(START_NEEDS.people.map(p => p.name)).toEqual(['Teun', 'Lotte']);
    const four = syncPeople(START_NEEDS, 4);
    expect(four.people.map(p => p.name)).toEqual(['Teun', 'Lotte', 'Bram', 'Fien']);
    expect(syncPeople(four, 4)).toBe(four);
    expect(syncPeople(four, 1).people).toHaveLength(1);
  });

  it('struiken leveren geen maaltijden en oude voorraden verdwijnen', () => {
    const old = readNeeds({ ...START_NEEDS, food: 30 })!;
    expect(old).toEqual(START_NEEDS);
    const res = passMinutes(old, forestCamp(), 200);
    expect(res.needs.people.every(p => hungerState(p).level !== 'goed')).toBe(true);
  });

  it('ze stoken het vuur weer op als ze het koud krijgen', () => {
    const map = camp();
    expect(fireMinutes(map)).toBe(BEHOEFTEN.vuurMinuten);
    const short = passMinutes(START_NEEDS, map, 25).needs.people[0];
    expect(short.warmth).toBeGreaterThan(START_NEEDS.people[0].warmth);
    const long = passMinutes(START_NEEDS, map, 180);
    expect(long.litAt).toBeGreaterThan(0);
    expect(long.burned).toBeGreaterThan(fireMinutes(map));
    expect(long.needs.people[0].warmth).toBeGreaterThanOrEqual(39);
    const cold = passMinutes(START_NEEDS, field(4), 180).needs.people[0];
    expect(warmthState(cold).level).toBe('nood');
    expect(moodFor(cold, START_NEEDS)).toBe('koud');
  });

  it('een houtstapel laat het vuur langer branden, een huis houdt warm', () => {
    let map = camp();
    map = okMap(placeItem(map, 'houtstapel', hex(2, 0)));
    expect(fireMinutes(map)).toBe(BEHOEFTEN.vuurMinuten + BEHOEFTEN.vuurPerStapel);
    map = okMap(placeItem(map, 'lindenhuisje', hex(-2, 0), 0, 99));
    expect(beds(map)).toBe(3);
    const res = passMinutes(START_NEEDS, map, 180).needs.people;
    expect(res.every(p => p.warmth >= BEHOEFTEN.huisWarmte - 1e-9)).toBe(true);
  });

  it('honger en kou drukken het werk', () => {
    const p = START_NEEDS.people[0];
    expect(workRate(p)).toBe(1);
    expect(workRate({ ...p, fullness: 30 })).toBe(BEHOEFTEN.werkBijTrek);
    expect(workRate({ ...p, fullness: 90, warmth: 5 })).toBe(BEHOEFTEN.werkBijNood);
  });

  it('honger en kou kosten geen focustijd: van 12 tot 21 focussen is 9 uur', () => {
    const map = camp();
    const cold = { ...START_PROGRESS, needs: { ...START_NEEDS, people: START_NEEDS.people.map(p => ({ ...p, warmth: 10, fullness: 10 })) } };
    const done = settle(startRound(cold, 0, 9 * 60, 1), map, 1e6).progress;
    expect(done.energy).toBe(9 * 60);
    expect(forecast(cold, map, 9 * 60).energy).toBe(9 * 60);
    expect(done.needs?.people[0].fullness).toBe(0);
  });

  it('bewaart en leest de behoeften mee met de rustvoortgang', () => {
    const map = camp();
    const done = settle(startRound(START_PROGRESS, 0, 50, 1), map, 1e6).progress;
    const back = deserializeProgress(serializeProgress(done));
    expect(back.needs).toEqual(done.needs);
    expect(readNeeds({ people: [{ id: 1, fullness: 300, warmth: -4 }], food: 99 })).toEqual({
      people: [{ id: 1, name: 'Teun', fullness: 100, warmth: 0 }],
    });
    expect(readNeeds(null)).toBeUndefined();
  });
});

describe('vissen bij de voedselkraam', () => {
  const withStall = () => {
    let map = camp();
    for (let r = -4; r <= 4; r++) map = okMap(setTerrain(map, hex(3, r), WATER));
    map = okMap(placeItem(map, 'vistent', hex(2, -1)));
    return okMap(placeItem(map, 'voedsel', hex(2, 0)));
  };

  it('zonder kraam geen vis; met een kraam aan het water vissen ze zelf', () => {
    expect(fishingStalls(camp())).toEqual([]);
    const shore = okMap(setTerrain(camp(), hex(1, 0), WATER));
    const storage = okMap(placeItem(shore, 'voedsel', hex(2, 0)));
    expect(passMinutes(START_NEEDS, storage, 120).caught).toBe(0);
    const map = withStall();
    expect(fishingStalls(map)).toHaveLength(1);
    const res = passMinutes(START_NEEDS, map, 120);
    expect(res.caught).toBeCloseTo(6, 5);
  });

  it('ze eten eerst vis, en na de ronde ligt de rest in de kraam', () => {
    const map = withStall();
    const hungry = { ...START_PROGRESS, needs: { ...START_NEEDS, people: START_NEEDS.people.map(p => ({ ...p, fullness: 50 })) } };
    const done = settle(startRound(hungry, 0, 240, 1), map, 1e7);
    const r = done.progress.result!;
    expect(r.fishEaten).toBeGreaterThan(0);
    // hele vissen in de kraam: een half gevangen vis telt nog niet
    expect(Math.abs(fishStock(done.map) - (r.caught! - r.fishEaten!))).toBeLessThanOrEqual(1);
    expect(done.progress.needs).not.toHaveProperty('fish');
  });

  it('storeFish vult de kramen tot ze vol zijn', () => {
    let map = withStall();
    map = okMap(placeItem(map, 'voedsel', hex(-2, 2)));
    const full = storeFish(map, 15);
    expect(fishStock(full)).toBe(15);
  });
});

it('toont Teuns profiel en geeft honger voorrang op de woonwens', () => {
  const teun = { ...START_NEEDS.people[0], fullness: 85, warmth: 75 };
  expect(profileFor(teun, START_NEEDS, camp())).toMatchObject({
    happiness: 65, social: 45, comfort: 30, wish: expect.stringContaining('eigen huisje'),
  });
  expect(profileFor({ ...teun, fullness: 5 }, START_NEEDS, camp()).wish).toContain('eten');
});

it('geeft Teun en Lotte verschillende wensen die met het dorp veranderen', () => {
  const [teun, lotte] = START_NEEDS.people;
  const start = forestCamp();
  expect(profileFor(teun, START_NEEDS, start).wish).toContain('eigen huisje');
  expect(profileFor(lotte, START_NEEDS, start).wish).toContain('eten');
  const hut = okMap(placeItem(camp(), 'sprokkelhut', hex(2, 0)));
  expect(profileFor(teun, START_NEEDS, hut).wish).not.toContain('huisje');
  const stall = okMap(placeItem(hut, 'voedsel', hex(-2, 0)));
  expect(profileFor(teun, START_NEEDS, stall).wish).toContain('water');
  const river = okMap(placeItem(okMap(setTerrain(stall, hex(-3, 0), WATER)), 'vistent', hex(-2, -1)));
  expect(profileFor(teun, START_NEEDS, river).wish).toContain('graan');
  expect(profileFor(lotte, START_NEEDS, river).wish).toContain('huisje');
});

it('geeft ook bij dezelfde honger of kou iedere bewoner een eigen zin', () => {
  const group = syncPeople(START_NEEDS, 6);
  for (const fullness of [5, 85]) {
    const map = camp();
    const lines = group.people.map(p => profileFor({ ...p, fullness, warmth: 5 }, group, map).wish);
    expect(new Set(lines).size).toBe(group.people.length);
  }
});

describe('eten en opwarmen aan het vuur', () => {
  const shop = okMap(placeItem(camp(), 'voedsel', hex(2, 0)));
  const id = [...shop.items.values()].find(i => i.type === 'voedsel')!.id;
  const hungry = { people: START_NEEDS.people.map(p => ({ ...p, fullness: 45, warmth: 35 })) };

  it('deelt de laatste vis en het laatste brood zonder graan op te eten', () => {
    const stocked = storeFood(shop, id, { vis: 1, brood: 1, graan: 4 });
    const pause = passMinutes(hungry, stocked, 1, true);
    expect(pause.needs.people.map(p => p.lastMeal)).toEqual(['vis', 'brood']);
    expect(pause.needs.people.map(p => p.fullness)).toEqual([85, 80]);
    expect(pause.needs.people.every(p => p.warmth > 35)).toBe(true);
    expect(applyFood(stocked, pause.changes).items.get(id)?.food).toEqual({ vis: 0, brood: 0, graan: 4 });
    expect(stocked.items.get(id)?.food?.vis).toBe(1);
    expect(pause.work).toBe(0);
  });

  it('wisselt vis en brood af, boekt precies één keer af en onthoudt de maaltijd', () => {
    const stocked = storeFood(shop, id, { vis: 4, brood: 4, graan: 0 });
    const start = startRound({ ...START_PROGRESS, needs: hungry }, 0, 100, 1);
    const done = settle(start, stocked, 100000);
    expect(done.progress.result).toMatchObject({ fishEaten: 2, breadEaten: 2 });
    expect(done.map.items.get(id)?.food).toMatchObject({ vis: 2, brood: 2 });
    expect(settle(done.progress, done.map, 110000).map).toBe(done.map);
    expect(deserializeProgress(serializeProgress(done.progress)).needs).toEqual(done.progress.needs);
  });

  it('toont verdriet bij gebrek aan eten en stopt daarmee na het eten', () => {
    const person = { ...hungry.people[0], warmth: 75 };
    expect(moodFor(person, hungry)).toBe('verdrietig');
    const meal = passMinutes({ ...hungry, people: [person] }, storeFood(shop, id, { vis: 0, graan: 1, brood: 1 }), 1);
    expect(moodFor(meal.needs.people[0], meal.needs)).toBeUndefined();
  });
});
