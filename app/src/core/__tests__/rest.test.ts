import { hex } from '../hex';
import { placeItem } from '../map';
import {
  MAX_ROUND_MINUTES,
  START_PROGRESS,
  clampMinutes,
  clampRoundMinutes,
  pauseAt,
  pausesIn,
  restedMinutes,
  deserializeProgress,
  fireStage,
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
    expect(unlockedPlans(0).map((p) => p.type)).toEqual(['houtstapel', 'lindenhuisje']);
    expect(nextUnlock(0)?.type).toBe('brug');
    const r = settle(startRound({ ...START_PROGRESS, totalMinutes: 100 }, 0, 25), map(), 25 * MIN);
    expect(r.progress.result!.unlocked).toEqual(['brug']);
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

describe('rustdag met pauzes', () => {
  it('één pauze per 2 uur, gelijk verdeeld; pauzes tellen niet als rust', () => {
    expect(pausesIn(480, 10).map(p => p.start)).toEqual([91, 187, 283, 379]);
    expect(pausesIn(480)).toEqual([]);
    expect(pausesIn(100, 15)).toEqual([]);
    expect(restedMinutes(480, 10)).toBe(440);
    expect(restedMinutes(480, 15, 100)).toBe(89);
    expect(clampRoundMinutes(15 * 60)).toBe(900);
    expect(clampRoundMinutes(9999)).toBe(MAX_ROUND_MINUTES);
  });

  it('een ronde van 8 uur met 4 pauzes levert 8 uur op: pauzes horen bij het focusvenster', () => {
    const p = startRound(START_PROGRESS, 0, 480, 1 / 60, 15);
    const done = settle(p, map(), 480 * 1000);
    expect(done.settled).toBe(true);
    expect(done.progress.totalMinutes).toBe(480);
    expect(done.progress.result).toMatchObject({ rested: 480, energy: 480 });
    expect(done.progress.energy).toBe(480);
    expect(pauseAt(p.round!, 100)).toEqual({ now: true, start: 89, length: 15 });
    expect(pauseAt(p.round!, 50)).toEqual({ now: false, start: 89, length: 15 });
    const back = deserializeProgress(serializeProgress(p));
    expect(back.round).toMatchObject({ minutes: 480, pause: 15 });
  });
});

describe('focustijd telt precies', () => {
  it('9u37 focussen levert +9u37m op, ook met meer bewoners', () => {
    const m = map();
    const done = settle(startRound({ ...START_PROGRESS, energy: 30 }, 0, 9 * 60 + 37, 1), m, 1e8).progress;
    expect(done.result?.stored).toBe(9 * 60 + 37);
    expect(done.energy).toBe(30 + 9 * 60 + 37);
  });
});
