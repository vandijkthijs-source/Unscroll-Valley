import { hex } from '../hex';
import { WATER, placeItem, setTerrain } from '../map';
import {
  BEHOEFTEN, START_NEEDS, adviceFor, beds, berryBushes, fireMinutes, fishStock, fishingStalls, hungerState, passMinutes, storeFish,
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

  it('zonder struiken raakt de voorraad op en krijgen ze honger', () => {
    const map = camp();
    expect(berryBushes(map)).toBe(0);
    const res = passMinutes(START_NEEDS, map, 400);
    expect(res.needs.food).toBeLessThan(1);
    expect(res.eaten).toBe(BEHOEFTEN.startVoorraad);
    expect(res.needs.people.every(p => hungerState(p).level !== 'goed')).toBe(true);
  });

  it('struiken bij het vuur geven bessen; verder weg telt niet', () => {
    let map = camp();
    map = okMap(placeItem(map, 'struweel_els', hex(1, 0)));
    map = okMap(placeItem(map, 'struweel_linde', hex(0, 2)));
    map = okMap(placeItem(map, 'struweel_els', hex(4, 0)));
    expect(berryBushes(map)).toBe(2);
    const res = passMinutes({ ...START_NEEDS, food: 0 }, map, 60);
    expect(res.picked).toBeCloseTo(2, 5);
  });

  it('het startbos voedt twee bewoners in een gewone ronde', () => {
    const map = forestCamp();
    expect(berryBushes(map)).toBeGreaterThanOrEqual(2);
    let needs = START_NEEDS;
    for (let i = 0; i < 8; i++) needs = passMinutes(needs, map, 25).needs;
    expect(needs.people.every(p => hungerState(p).level === 'goed')).toBe(true);
  });

  it('het vuur houdt warm; daarna koelt wie geen huis heeft af', () => {
    const map = camp();
    expect(fireMinutes(map)).toBe(BEHOEFTEN.vuurMinuten);
    const short = passMinutes(START_NEEDS, map, 25).needs.people[0];
    expect(short.warmth).toBeGreaterThan(START_NEEDS.people[0].warmth);
    const long = passMinutes(START_NEEDS, map, 180).needs.people[0];
    expect(warmthState(long).level).toBe('nood');
    expect(adviceFor(long, START_NEEDS, map)).toContain('houtstapel');
  });

  it('een houtstapel laat het vuur langer branden, een huis houdt warm', () => {
    let map = camp();
    map = okMap(placeItem(map, 'houtstapel', hex(2, 0)));
    expect(fireMinutes(map)).toBe(BEHOEFTEN.vuurMinuten + BEHOEFTEN.vuurPerStapel);
    map = okMap(placeItem(map, 'lindenhuisje', hex(-2, 0), 0, 99));
    expect(beds(map)).toBe(2);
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
    expect(done.result?.eaten).toBeGreaterThan(0);
  });

  it('bewaart en leest de behoeften mee met de rustvoortgang', () => {
    const map = camp();
    const done = settle(startRound(START_PROGRESS, 0, 50, 1), map, 1e6).progress;
    const back = deserializeProgress(serializeProgress(done));
    expect(back.needs).toEqual(done.needs);
    expect(readNeeds({ people: [{ id: 1, fullness: 300, warmth: -4 }], food: 99 })).toEqual({
      people: [{ id: 1, name: 'Teun', fullness: 100, warmth: 0 }], food: BEHOEFTEN.maxVoorraad,
    });
    expect(readNeeds(null)).toBeUndefined();
  });
});

describe('vissen bij de voedselkraam', () => {
  const withStall = () => {
    let map = camp();
    for (let r = -4; r <= 4; r++) map = okMap(setTerrain(map, hex(3, r), WATER));
    return okMap(placeItem(map, 'voedsel', hex(2, 0)));
  };

  it('zonder kraam geen vis; met een kraam aan het water vissen ze zelf', () => {
    expect(fishingStalls(camp())).toEqual([]);
    const map = withStall();
    expect(fishingStalls(map)).toHaveLength(1);
    const res = passMinutes({ ...START_NEEDS, food: 0 }, map, 120);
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
