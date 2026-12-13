import { hex } from '../hex';
import { placeItem } from '../map';
import {
  START_PROGRESS,
  clampMinutes,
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
import { field, okMap } from './helpers';

const MIN = 60_000;
// zonder kampvuur gaat een ploeg zonder taken alleen sprokkelen: 1 hout per minuut
const map = () => field(2);

describe('rustronde', () => {
  it('rusttijd: 5 tot 60 minuten in stappen van 5', () => {
    expect([1, 7, 13, 25, 59, 90].map(clampMinutes)).toEqual([5, 5, 15, 25, 60, 60]);
  });

  it('rondt pas af als de tijd om is', () => {
    const p = startRound(START_PROGRESS, 0, 25);
    expect(settle(p, map(), 25 * MIN - 1).settled).toBe(false);
    const done = settle(p, map(), 25 * MIN);
    expect(done.settled).toBe(true);
    expect(done.progress).toMatchObject({ wood: 25, totalMinutes: 25, round: null });
    expect(done.progress.result).toMatchObject({ minutes: 25, energy: 50, wood: 25 });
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
    expect(twice.progress.wood).toBe(15);
  });

  it('een klok die terugloopt rondt niet af', () => {
    const p = startRound(START_PROGRESS, 100 * MIN, 15);
    expect(settle(p, map(), 50 * MIN).settled).toBe(false);
    expect(fireStage(p.round, 50 * MIN)).toBe(0);
  });

  it('testmodus: 1 minuut = 1 seconde, zelfde opbrengst', () => {
    const p = startRound(START_PROGRESS, 0, 25, 1);
    expect(settle(p, map(), 24_999).settled).toBe(false);
    expect(settle(p, map(), 25_000).progress.wood).toBe(25);
  });

  it('meer bewoners: meer werk', () => {
    const big = okMap(placeItem(field(3), 'lindenhuisje', hex(0, 0)));
    const r = settle(startRound(START_PROGRESS, 0, 10), big, 10 * MIN);
    expect(r.progress.result).toMatchObject({ energy: 40, wood: 20 });
  });
});

describe('wat je ziet en wat vrijkomt', () => {
  it('het vuur brandt op: fel, laag, smeulend', () => {
    const p = startRound(START_PROGRESS, 0, 30);
    expect([0, 9, 11, 19, 21, 29].map((m) => fireStage(p.round, m * MIN))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(fireStage(null, 0)).toBe(0);
  });

  it('de houtstapel groeit met het hout', () => {
    expect([0, 19, 20, 59, 60].map(pileStage)).toEqual([0, 0, 1, 1, 2]);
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
