import { hex } from '../hex';
import { placeItem } from '../map';
import {
  MAX_ROUND_MINUTES,
  START_PROGRESS,
  clampMinutes,
  clampRoundMinutes,
  deserializeProgress,
  fireStage,
  loadCampProgress,
  nextUnlock,
  pileStage,
  serializeProgress,
  settle,
  startRound,
  stopRound,
  unlockedPlans,
} from '../rest';
import { field, okMap, withPiles } from './helpers';

const MIN = 60_000;
// zonder kampvuur gaat een ploeg zonder taken alleen sprokkelen: 1 hout per minuut; twee stapels: 60 hout past
const map = () => withPiles(field(2), [hex(2, -2), hex(-2, 2)]);

describe('rustronde', () => {
  it('rusttijd: 5 minuten tot 3 uur in stappen van 5', () => {
    expect([1, 7, 13, 25, 59, 90, 240].map(clampMinutes)).toEqual([5, 5, 15, 25, 60, 90, 180]);
  });

  it('rondt pas af als de tijd om is', () => {
    const p = startRound(START_PROGRESS, 0, 25);
    expect(settle(p, map(), 25 * MIN - 1).settled).toBe(false);
    const done = settle(p, map(), 25 * MIN);
    expect(done.settled).toBe(true);
    // zonder taken spaart de ploeg energie op: 2 per minuut
    // rusttijd: 25 minuten rust = 25 minuten gespaard, hoeveel bewoners er ook zijn
    expect(done.progress).toMatchObject({ wood: 0, energy: 25, totalMinutes: 25, round: null });
    expect(done.progress.result).toMatchObject({ minutes: 25, energy: 25, wood: 0, stored: 25 });
  });

  it('vroeg stoppen zonder afgemaakte taken levert niets op', () => {
    const p = startRound({ ...START_PROGRESS, wood: 7, totalMinutes: 30 }, 0, 25);
    const s = stopRound(p, map(), 20 * MIN);
    expect(s.progress).toMatchObject({ wood: 7, totalMinutes: 30, round: null });
    expect(settle(s.progress, s.map, 99 * MIN).settled).toBe(false);
  });

  it('wordt precies één keer afgerekend, hoe lang de app ook dicht was', () => {
    const once = settle(startRound(START_PROGRESS, 0, 15), map(), 1000 * MIN).progress;
    const twice = settle(once, map(), 2000 * MIN);
    expect(twice.settled).toBe(false);
    expect(twice.progress.energy).toBe(15);
  });

  it('een klok die terugloopt rondt niet af', () => {
    const p = startRound(START_PROGRESS, 100 * MIN, 15);
    expect(settle(p, map(), 50 * MIN).settled).toBe(false);
    expect(fireStage(p.round, 50 * MIN)).toBe(0);
  });

  it('testmodus: 1 minuut = 1 seconde, zelfde opbrengst', () => {
    const p = startRound(START_PROGRESS, 0, 25, 1);
    expect(settle(p, map(), 24_999).settled).toBe(false);
    expect(settle(p, map(), 25_000).progress.energy).toBe(25);
  });

  it('meer bewoners: niet meer rusttijd', () => {
    const big = okMap(placeItem(withPiles(field(3), [hex(3, -3)]), 'lindenhuisje', hex(0, 0)));
    const r = settle(startRound(START_PROGRESS, 0, 10), big, 10 * MIN);
    expect(r.progress.result).toMatchObject({ energy: 10, wood: 0, stored: 10 });
  });
});

describe('wat je ziet en wat vrijkomt', () => {
  it('het vuur brandt op: fel, laag, smeulend', () => {
    const p = startRound(START_PROGRESS, 0, 30);
    expect([0, 9, 11, 19, 21, 29].map((m) => fireStage(p.round, m * MIN))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(fireStage(null, 0)).toBe(0);
  });

  it('de houtstapel groeit met zijn vulling: leeg, half, vol', () => {
    expect([0, 9, 10, 29, 30].map((w) => pileStage(w, 30))).toEqual([0, 0, 1, 1, 2]);
  });

  it('bouwplannen komen vrij met de totale rusttijd', () => {
    expect(unlockedPlans(0).map((p) => p.type)).toEqual(['voedsel', 'houtstapel', 'steenstapel', 'veldbloemen', 'struweel_els']);
    expect(nextUnlock(0)?.type).toBe('jonge_eik');
    expect(nextUnlock(0, 'gebouw')?.type).toBe('kampvuur');
    expect(nextUnlock(15, 'natuur')?.type).toBe('jonge_linde');
    const r = settle(startRound({ ...START_PROGRESS, totalMinutes: 100 }, 0, 25), map(), 25 * MIN);
    expect(r.progress.result!.unlocked).toEqual(['kampvuur']);
    const spent = deserializeProgress(serializeProgress({ ...r.progress, energy: 0 }));
    expect(unlockedPlans(spent.totalMinutes).map(p => p.type)).toContain('kampvuur');
    expect(nextUnlock(spent.totalMinutes, 'gebouw')?.type).toBe('brug');
    expect(nextUnlock(960)).toBeUndefined();
    expect(unlockedPlans(960).map(p => p.type)).not.toContain('lindenhuisje');
  });
});

describe('opslag', () => {
  it('bewaart en herstelt de voortgang, met een lopende ronde', () => {
    const p = startRound({ ...START_PROGRESS, wood: 12, totalMinutes: 40 }, 123, 25, 1);
    expect(deserializeProgress(serializeProgress(p))).toEqual({ ...p, result: null });
  });

  it('niets of onzin bewaard: begin bij de start', () => {
    expect(deserializeProgress(null)).toEqual(START_PROGRESS);
    expect(deserializeProgress('{kapot')).toEqual(START_PROGRESS);
    expect(deserializeProgress('{"wood":-4,"blueprints":[{"kind":"molen"}]}')).toEqual(START_PROGRESS);
  });
});

it('herstelt een oude ronde zonder pauzes en telt de hele duur', () => {
  expect(clampRoundMinutes(900)).toBe(900);
  expect(clampRoundMinutes(9999)).toBe(MAX_ROUND_MINUTES);
  const old = startRound(START_PROGRESS, 0, 480, 1);
  const restored = deserializeProgress(serializeProgress({ ...old, round: { ...old.round!, ...{ pause: 15 } } }));
  expect(restored.round).toEqual({ start: 0, minutes: 480, secondsPerMinute: 1 });
  expect(settle(restored, map(), 479999).settled).toBe(false);
  const done = settle(restored, map(), 480000);
  expect(done.progress.result).toMatchObject({ rested: 480, energy: 480 });
  expect(done.progress.energy).toBe(480);
});

describe('focustijd telt precies', () => {
  it('9u37 focussen levert +9u37m op, ook met meer bewoners', () => {
    const m = map();
    const done = settle(startRound({ ...START_PROGRESS, energy: 30 }, 0, 9 * 60 + 37, 1), m, 1e8).progress;
    expect(done.result?.stored).toBe(9 * 60 + 37);
    expect(done.energy).toBe(30 + 9 * 60 + 37);
  });
});

it('geeft het testdorp eenmalig bouwtegoed zonder plannen vrij te spelen', () => {
  const start = loadCampProgress(null, true);
  expect(start).toMatchObject({ energy: 600, totalMinutes: 0 });
  expect(unlockedPlans(start.totalMinutes)).toEqual(unlockedPlans(START_PROGRESS.totalMinutes));
  expect(loadCampProgress(null, false)).toEqual(START_PROGRESS);
  const empty = loadCampProgress(serializeProgress({ ...start, energy: 0 }), true);
  expect(empty.energy ?? 0).toBe(0);
  const after = settle(startRound(empty, 0, 30, 1), map(), 30000).progress;
  expect(after.energy).toBe(30);
  expect(after.result?.unlocked).toEqual(['jonge_eik']);
  expect(loadCampProgress(serializeProgress(after), true).totalMinutes).toBe(30);
});

it('ontgrendelt de voedselketen en woning via hun eigen gebouwen', () => {
  const start = field(4);
  const storage = okMap(placeItem(start, 'voedsel', hex(0, 0)));
  const farm = okMap(placeItem(storage, 'graanakker', hex(2, 0)));
  const wood = okMap(placeItem(start, 'houtstapel', hex(1, 0)));
  const types = (m: typeof start) => unlockedPlans(0, m).map(p => p.type);
  expect(types(storage)).toEqual(expect.arrayContaining(['vistent', 'graanakker']));
  expect(types(storage)).not.toContain('molen');
  expect(types(farm)).toContain('molen');
  expect(types(wood)).toContain('sprokkelhut');
  expect(types(wood)).not.toContain('vistent');
  expect(unlockedPlans(5000, start).some(p => p.requires)).toBe(false);
});

describe('de bakkerij komt na graan en molen', () => {
  it('eerst graanakker, dan molen, dan bakkerij', () => {
    const names = (m: ReturnType<typeof field>) => unlockedPlans(0, m).map((p) => p.type);
    const base = field(5);
    expect(names(base)).not.toContain('molen');
    expect(names(base)).not.toContain('bakkerij');
    // een afgebouwde graanakker (stadium 3) opent de molen
    const withField = okMap(placeItem(base, 'graanakker', hex(0, 0), 0, 3));
    expect(names(withField)).toContain('molen');
    expect(names(withField)).not.toContain('bakkerij');
    const withMill = okMap(placeItem(withField, 'molen', hex(3, 0), 0, 4));
    expect(names(withMill)).toContain('bakkerij');
  });
});
