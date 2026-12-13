/**
 * Rusten en progressie (zie docs/rusten-en-progressie.md en docs/taken-wachtrij.md).
 *
 * Jij rust, het dorp werkt. Een ronde levert werk op: rustminuten × bewoners. De bewoners
 * werken de schaduwen af die je bij het kampvuur hebt neergezet (core/tasks.ts). Een ploeg
 * zonder taak sprokkelt hout en kapt of verkent vanzelf (core/forest.ts).
 * Vroeg stoppen: wat af is blijft af; half werk en gesprokkeld hout vervallen.
 *
 * Alles hier is puur: tijd komt binnen als getal (ms), de kaart als StadMap.
 */
import { ItemTypeId } from './catalog';
import { Cut, clearOldStumps, forestWork } from './forest';
import { StadMap } from './map';
import { BALANS, Blueprint, TaskKind, costOf, villagers, work } from './tasks';

export const MIN_MINUTES = 5;
export const MAX_MINUTES = 60;
export const STEP_MINUTES = 5;
/** Vaste klikpunten op de rustcirkel. */
export const SNAP_MINUTES = [15, 25, 50] as const;

/** Bouwplannen en vanaf hoeveel minuten totale rust ze vrijkomen. Prijzen staan in BALANS (core/tasks.ts). */
export type Plan = { readonly type: ItemTypeId; readonly unlockAt: number };

export const PLANS: readonly Plan[] = [
  { type: 'houtstapel', unlockAt: 0 },
  { type: 'lindenhuisje', unlockAt: 0 },
  { type: 'brug', unlockAt: 120 },
];

export function planFor(type: ItemTypeId): Plan | undefined {
  return PLANS.find((p) => p.type === type);
}

export function unlockedPlans(totalMinutes: number): Plan[] {
  return PLANS.filter((p) => totalMinutes >= p.unlockAt);
}

/** Plannen die vrijkomen als het totaal van `before` naar `after` gaat. */
export function newlyUnlocked(before: number, after: number): Plan[] {
  return PLANS.filter((p) => p.unlockAt > before && p.unlockAt <= after);
}

/** Het volgende plan dat nog vrij moet komen. */
export function nextUnlock(totalMinutes: number): Plan | undefined {
  return PLANS.filter((p) => p.unlockAt > totalMinutes).sort((a, b) => a.unlockAt - b.unlockAt)[0];
}

export type Round = {
  /** Starttijd in ms. */
  readonly start: number;
  readonly minutes: number;
  /** 60 = echt; 1 = testmodus (1 minuut = 1 seconde). */
  readonly secondsPerMinute: number;
};

export type Progress = {
  /** Kap- en verkenminuten die nog geen hele taak vormden. */
  readonly forestMinutes?: number;
  /** Hout op de stapel. */
  readonly wood: number;
  /** Alle afgemaakte rustminuten samen. */
  readonly totalMinutes: number;
  /** De schaduwen, in de volgorde waarin de bewoners ze doen. */
  readonly blueprints: readonly Blueprint[];
  readonly nextBlueprint: number;
  readonly round: Round | null;
  /** Laatste afgeronde ronde, voor het "terug"-scherm; null als dat gezien is. */
  readonly result: RoundResult | null;
};

export type RoundResult = {
  readonly minutes: number;
  /** Werk dat de bewoners deden (bewonerminuten). */
  readonly energy: number;
  /** Hout erbij (min wat in gebouwen ging). */
  readonly wood: number;
  readonly completed: readonly { readonly kind: TaskKind; readonly type?: ItemTypeId }[];
  readonly cuts?: readonly Cut[];
  readonly discovered?: number;
  readonly unlocked: readonly ItemTypeId[];
  readonly newVillagers: number;
  /** Vroeg gestopt: alleen wat af was telt. */
  readonly stopped?: boolean;
};

export const START_PROGRESS: Progress = { wood: 0, totalMinutes: 0, blueprints: [], nextBlueprint: 1, round: null, result: null };

export function clampMinutes(m: number): number {
  const stepped = Math.round(m / STEP_MINUTES) * STEP_MINUTES;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, stepped));
}

// ---------------------------------------------------------------------------
// Rustronde

export function roundEnd(round: Round): number {
  return round.start + round.minutes * round.secondsPerMinute * 1000;
}

/** Hoe ver de ronde is, 0 … 1. Een klok die terugloopt telt als 0. */
export function roundFraction(round: Round, now: number): number {
  const total = roundEnd(round) - round.start;
  return Math.min(1, Math.max(0, (now - round.start) / total));
}

export function startRound(progress: Progress, now: number, minutes: number, secondsPerMinute = 60): Progress {
  if (progress.round) return progress;
  return { ...progress, round: { start: now, minutes: clampMinutes(minutes), secondsPerMinute }, result: null };
}

/** Wat een ronde van zoveel minuten zou opleveren (voor de rustcirkel). */
export function forecast(progress: Progress, map: StadMap, minutes: number) {
  const res = work(map, progress.wood, progress.blueprints, minutes);
  return {
    energy: minutes * villagers(map),
    completed: res.completed,
    wood: Math.floor(res.wood) - progress.wood,
    unlocks: newlyUnlocked(progress.totalMinutes, progress.totalMinutes + minutes).map((x) => x.type),
  };
}

/**
 * Rond de ronde af als de tijd om is. Eén keer: daarna is `round` null, zodat dubbel
 * openen of opnieuw afronden niets meer oplevert. Alleen de gekozen minuten tellen,
 * hoe lang de app ook dicht was.
 */
export function settle(progress: Progress, map: StadMap, now: number): { progress: Progress; map: StadMap; settled: boolean } {
  const round = progress.round;
  if (!round || now < roundEnd(round)) return { progress, map, settled: false };
  const minutes = round.minutes;
  const before = villagers(map);
  const res = work(clearOldStumps(map), progress.wood, progress.blueprints, minutes);
  let nextMap = res.map;
  const wood = Math.floor(res.wood);
  const cuts = [...res.cuts];
  let found = res.found.length;
  let forestMinutes = progress.forestMinutes;
  // een ploeg zonder taken gaat zelf het bos in
  if (res.queue.length === 0 && res.idle > 0) {
    const forest = forestWork(nextMap, Math.floor(res.idle), progress.forestMinutes);
    nextMap = forest.map;
    cuts.push(...forest.cuts);
    found += forest.found.length;
    forestMinutes = forest.remaining;
  }
  const totalMinutes = progress.totalMinutes + minutes;
  return {
    settled: true,
    map: nextMap,
    progress: {
      forestMinutes,
      wood,
      totalMinutes,
      blueprints: res.queue,
      nextBlueprint: progress.nextBlueprint,
      round: null,
      result: {
        minutes,
        energy: minutes * before,
        wood: wood - progress.wood,
        completed: res.completed.map((d) => ({ kind: d.bp.kind, type: d.bp.type })),
        cuts,
        discovered: found,
        unlocked: newlyUnlocked(progress.totalMinutes, totalMinutes).map((x) => x.type),
        newVillagers: villagers(nextMap) - before,
      },
    },
  };
}

/**
 * Vroeg stoppen: schaduwen die al af zijn blijven af. Half werk, begonnen bouwplekken
 * en gesprokkeld hout van deze ronde vervallen. Rustminuten tellen niet mee.
 */
export function stopRound(progress: Progress, map: StadMap, now: number): { progress: Progress; map: StadMap } {
  const round = progress.round;
  if (!round) return { progress, map };
  const elapsed = round.minutes * roundFraction(round, now);
  const done = new Set(work(map, progress.wood, progress.blueprints, elapsed).completed.map((d) => d.bp.id));
  if (done.size === 0) return { progress: { ...progress, round: null }, map };
  // alleen de afgemaakte taken nog eens uitvoeren: zo blijft de rest onaangeroerd
  const only = progress.blueprints.filter((b) => done.has(b.id));
  const res = work(map, progress.wood, only, elapsed);
  const before = villagers(map);
  // hout: wat de afgemaakte taken opleverden en kostten, zonder sprokkelhout
  let wood = progress.wood;
  for (const b of only) {
    if (b.kind === 'kappen') wood += BALANS.kappen.oogst;
    if (b.kind === 'bouwen' && !b.site) wood -= costOf(b).wood;
  }
  wood = Math.max(0, wood);
  return {
    map: res.map,
    progress: {
      ...progress,
      wood,
      blueprints: progress.blueprints.filter((b) => !done.has(b.id)),
      round: null,
      result: {
        minutes: 0,
        energy: 0,
        wood: wood - progress.wood,
        completed: res.completed.map((d) => ({ kind: d.bp.kind, type: d.bp.type })),
        cuts: res.cuts,
        discovered: res.found.length,
        unlocked: [],
        newVillagers: villagers(res.map) - before,
        stopped: true,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Wat je tijdens het rusten ziet

/**
 * De kaart zoals hij er nu bij staat: wat af is staat er, bouwplekken in hun fase,
 * en welke ploeg aan welke schaduw werkt. Alleen weergave; de kaart zelf verandert pas bij afronden.
 */
export function liveWork(progress: Progress, map: StadMap, now: number) {
  const round = progress.round;
  if (!round) return null;
  return work(map, progress.wood, progress.blueprints, round.minutes * roundFraction(round, now));
}

/** Brandstand van het kampvuur: fel, laag, smeulend naarmate de ronde vordert. */
export function fireStage(round: Round | null, now: number): number {
  if (!round) return 0;
  const f = roundFraction(round, now);
  return f < 1 / 3 ? 0 : f < 2 / 3 ? 1 : 2;
}

/** Houtstapel: klein, middel of groot bij zoveel hout. */
export function pileStage(wood: number): number {
  return wood < 20 ? 0 : wood < 60 ? 1 : 2;
}

// ---------------------------------------------------------------------------
// Opslag

export function serializeProgress(p: Progress): string {
  return JSON.stringify({ format: 'stadje-rust', version: 2, ...p });
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const KINDS: readonly TaskKind[] = ['bouwen', 'planten', 'kappen', 'verkennen'];

function readBlueprint(raw: unknown): Blueprint | null {
  const b = raw as Record<string, unknown> | null;
  if (!b || typeof b.id !== 'string' || !KINDS.includes(b.kind as TaskKind)) return null;
  if (!isNum(b.q) || !isNum(b.r) || !isNum(b.rotation) || !isNum(b.done)) return null;
  return {
    id: b.id,
    kind: b.kind as TaskKind,
    type: typeof b.type === 'string' ? (b.type as ItemTypeId) : undefined,
    q: b.q,
    r: b.r,
    rotation: b.rotation,
    done: Math.max(0, b.done),
    site: typeof b.site === 'string' ? b.site : undefined,
  };
}

/** Leest een bewaarde voortgang; onleesbare onderdelen vallen terug op de start. */
export function deserializeProgress(text: string | null): Progress {
  if (!text) return START_PROGRESS;
  try {
    const raw = JSON.parse(text);
    const round = raw.round;
    // versie 1 had één project met hout in de steiger: dat hout komt terug op de stapel
    const refund = isNum(raw.project?.wood) ? Math.max(0, Math.floor(raw.project.wood)) : 0;
    const blueprints = Array.isArray(raw.blueprints) ? (raw.blueprints.map(readBlueprint).filter(Boolean) as Blueprint[]) : [];
    return {
      forestMinutes: isNum(raw.forestMinutes) && raw.forestMinutes >= 0 && raw.forestMinutes < 15 ? Math.floor(raw.forestMinutes) : undefined,
      wood: (isNum(raw.wood) && raw.wood >= 0 ? Math.floor(raw.wood) : 0) + refund,
      totalMinutes: isNum(raw.totalMinutes) && raw.totalMinutes >= 0 ? Math.floor(raw.totalMinutes) : 0,
      blueprints,
      nextBlueprint: isNum(raw.nextBlueprint) ? Math.max(1, Math.floor(raw.nextBlueprint)) : blueprints.length + 1,
      round:
        round && isNum(round.start) && isNum(round.minutes) && isNum(round.secondsPerMinute)
          ? { start: round.start, minutes: clampMinutes(round.minutes), secondsPerMinute: round.secondsPerMinute > 0 ? round.secondsPerMinute : 60 }
          : null,
      result: null,
    };
  } catch {
    return START_PROGRESS;
  }
}
