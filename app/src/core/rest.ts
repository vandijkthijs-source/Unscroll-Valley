/**
 * Rusten en progressie (zie docs/rusten-en-progressie.md en docs/taken-wachtrij.md).
 *
 * Jij rust, het dorp werkt. Een ronde levert werk op: rustminuten × bewoners. De bewoners
 * werken de schaduwen af die je bij het kampvuur hebt neergezet (core/tasks.ts). Een ploeg
 * zonder taak spaart energie op voor later; er wordt niets gekapt dat je niet zelf inplande.
 * Vroeg stoppen: wat af is blijft af; half werk en gespaarde energie van deze ronde vervallen.
 *
 * Alles hier is puur: tijd komt binnen als getal (ms), de kaart als StadMap.
 */
import { ItemTypeId } from './catalog';
import { Cut, clearOldStumps } from './forest';
import { StadMap } from './map';
import { Needs, START_NEEDS, passMinutes, readNeeds, storeFish, syncPeople } from './needs';
import { Blueprint, TaskKind, capacity, costOf, villagers, work, yieldOf } from './tasks';

export const MIN_MINUTES = 5;
/** Tot drie rondes op de rustcirkel (één ronde = 60 minuten). */
export const MAX_MINUTES = 180;
export const LAP_MINUTES = 60;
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
  /** 60 = echt; 1 = testmodus (1 minuut = 1 seconde); 1/60 = 1 uur per seconde. */
  readonly secondsPerMinute: number;
  /** Lengte van elke pauze in minuten (10 of 15); geen = zonder pauzes. */
  readonly pause?: number;
};

// ---------------------------------------------------------------------------
// Een rustdag: van nu tot een gekozen tijd, met pauzes

/** Een ronde duurt hooguit een dag. */
export const MAX_ROUND_MINUTES = 24 * 60;
/** Eén pauze per zoveel minuten rust; pauzes kun je 10 of 15 minuten maken. */
export const PAUSE_EVERY = 120;
export const PAUSE_LENGTHS = [10, 15] as const;

/** Geen afronding: een ronde eindigt precies op de gekozen tijd. */
export function clampRoundMinutes(m: number): number {
  return Math.min(MAX_ROUND_MINUTES, Math.max(MIN_MINUTES, m));
}

/** Pauzes, gelijk verdeeld over de ronde: 8 uur met pauzes = 4 pauzes. Begin in minuten na de start. */
export function pausesIn(minutes: number, pause?: number): { start: number; length: number }[] {
  if (!pause) return [];
  const n = Math.floor(minutes / PAUSE_EVERY);
  return Array.from({ length: n }, (_, i) => ({ start: Math.round(((i + 1) * minutes) / (n + 1) - pause / 2), length: pause }));
}

/** Rustminuten tot `upTo` (standaard de hele ronde): de pauzes tellen niet mee. */
export function restedMinutes(minutes: number, pause?: number, upTo = minutes): number {
  let rested = Math.min(upTo, minutes);
  for (const p of pausesIn(minutes, pause)) rested -= Math.max(0, Math.min(upTo, p.start + p.length) - p.start);
  return Math.max(0, rested);
}

/** De pauze die nu loopt, of de volgende, in minuten na de start. */
export function pauseAt(round: Round, elapsed: number): { now: boolean; start: number; length: number } | null {
  for (const p of pausesIn(round.minutes, round.pause)) {
    if (elapsed < p.start) return { now: false, ...p };
    if (elapsed < p.start + p.length) return { now: true, ...p };
  }
  return null;
}

export type Progress = {
  /** Kap- en verkenminuten die nog geen hele taak vormden. */
  readonly forestMinutes?: number;
  /** Hout op de stapel. */
  readonly wood: number;
  /** Opgespaarde energie (werk) uit extra rusttijd; gaat eerst naar de taken. */
  readonly energy?: number;
  /** Alle afgemaakte rustminuten samen. */
  readonly totalMinutes: number;
  /** De schaduwen, in de volgorde waarin de bewoners ze doen. */
  readonly blueprints: readonly Blueprint[];
  readonly nextBlueprint: number;
  readonly round: Round | null;
  /** Laatste afgeronde ronde, voor het "terug"-scherm; null als dat gezien is. */
  readonly result: RoundResult | null;
  /** Honger, warmte en de bessenvoorraad van de bewoners (core/needs.ts). */
  readonly needs?: Needs;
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
  /** Energie erbij (opgespaard) of eraf (gebruikt). */
  readonly stored?: number;
  /** Vroeg gestopt: alleen wat af was telt. */
  readonly stopped?: boolean;
  /** Minuten echt gerust (zonder pauzes). */
  readonly rested?: number;
  /** Vis gevangen en opgegeten. */
  readonly caught?: number;
  readonly fishEaten?: number;
  /** Bessen geplukt en gegeten (porties). */
  readonly picked?: number;
  readonly eaten?: number;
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

export function startRound(progress: Progress, now: number, minutes: number, secondsPerMinute = 60, pause?: number): Progress {
  if (progress.round) return progress;
  const round: Round = { start: now, minutes: clampRoundMinutes(minutes), secondsPerMinute, ...(pause ? { pause } : {}) };
  return { ...progress, round, result: null };
}

/** De behoeften van nu, met evenveel personen als er bewoners zijn. */
export function needsOf(progress: Progress, map: StadMap): Needs {
  return syncPeople(progress.needs ?? START_NEEDS, villagers(map));
}

/**
 * Gespaarde rusttijd na een ronde. Elke rustminuut levert één minuut op, hoeveel bewoners er
 * ook zijn; honger en kou drukken dat. `after - before` is het werk zonder behoeften
 * (minuten × bewoners), `done / full` het deel dat ze echt deden.
 */
/** Elke minuut in het focusvenster telt, pauzes inbegrepen; honger en kou kosten geen tijd. */
export function forecast(progress: Progress, map: StadMap, minutes: number) {
  const res = work(map, progress.wood, progress.blueprints, minutes, true, progress.energy ?? 0);
  return {
    /** Focustijd die deze ronde oplevert (minuten). */
    energy: Math.floor(minutes),
    /** Gespaarde focustijd na afloop. */
    stored: Math.floor((progress.energy ?? 0) + minutes),
    completed: res.completed,
    wood: Math.floor(res.wood) - progress.wood,
    unlocks: newlyUnlocked(progress.totalMinutes, progress.totalMinutes + minutes).map((x) => x.type),
  };
}

/**
 * Hoeveel minuten rust de hele rij kost (met de bewoners en het hout dat er is).
 * null als het niet binnen 8 uur lukt, bijvoorbeeld omdat er nooit genoeg hout komt.
 */
export function queueMinutes(progress: Progress, map: StadMap, extra: readonly Blueprint[] = []): number | null {
  const queue = [...progress.blueprints, ...extra];
  if (!queue.length) return 0;
  const res = work(map, progress.wood, queue, 480, false, progress.energy ?? 0);
  if (res.completed.length < queue.length) return null;
  return Math.ceil(Math.max(...res.completed.map((c) => c.minute)));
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
  const res = work(clearOldStumps(map), progress.wood, progress.blueprints, minutes, true, progress.energy ?? 0);
  const needs = passMinutes(needsOf(progress, map), map, minutes);
  // elke minuut van het focusvenster telt, ook de pauzes; honger en kou kosten geen focustijd
  const rested = minutes;
  // elke gefocuste minuut komt er precies bij: van 9:00 tot 18:37 focussen is +9u37m
  const energy = Math.floor((progress.energy ?? 0) + minutes);
  // gevangen en opgegeten vis staat in de voedselkramen op de kaart
  const nextMap = storeFish(res.map, needs.fish);
  const wood = Math.floor(res.wood);
  const cuts = [...res.cuts];
  const found = res.found.length;
  const forestMinutes = progress.forestMinutes;
  const totalMinutes = progress.totalMinutes + rested;
  return {
    settled: true,
    map: nextMap,
    progress: {
      forestMinutes,
      wood,
      energy,
      totalMinutes,
      blueprints: res.queue,
      nextBlueprint: progress.nextBlueprint,
      round: null,
      needs: syncPeople({ people: needs.needs.people, food: needs.needs.food }, villagers(nextMap)),
      result: {
        minutes,
        energy: Math.floor(minutes),
        rested,
        picked: Math.floor(needs.picked),
        caught: Math.floor(needs.caught),
        fishEaten: needs.fishEaten,
        eaten: needs.eaten,
        wood: wood - progress.wood,
        completed: res.completed.map((d) => ({ kind: d.bp.kind, type: d.bp.type })),
        cuts,
        discovered: found,
        unlocked: newlyUnlocked(progress.totalMinutes, totalMinutes).map((x) => x.type),
        newVillagers: villagers(nextMap) - before,
        stored: energy - (progress.energy ?? 0),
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
  const done = new Set(work(map, progress.wood, progress.blueprints, elapsed, false, progress.energy ?? 0).completed.map((d) => d.bp.id));
  if (done.size === 0) return { progress: { ...progress, round: null }, map };
  // alleen de afgemaakte taken nog eens uitvoeren: zo blijft de rest onaangeroerd
  const only = progress.blueprints.filter((b) => done.has(b.id));
  const res = work(map, progress.wood, only, elapsed, false, progress.energy ?? 0);
  const before = villagers(map);
  // hout: wat de afgemaakte taken opleverden en kostten
  let wood = progress.wood;
  for (const b of only) {
    wood += yieldOf(b);
    if (b.kind === 'bouwen' && !b.site) wood -= costOf(b).wood;
  }
  wood = Math.max(0, Math.min(Math.max(progress.wood, capacity(res.map)), wood));
  return {
    map: res.map,
    progress: {
      ...progress,
      wood,
      energy: Math.floor(res.energy),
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
  return work(map, progress.wood, progress.blueprints, round.minutes * roundFraction(round, now), true, progress.energy ?? 0);
}

/**
 * Brandstand van het kampvuur: fel, laag, smeulend naarmate de ronde vordert.
 * Met `burn` (minuten dat het vuur brandt, core/needs.ts) volgt het vuur de warmte:
 * fel tot halverwege, laag tot het opbrandt, daarna smeulend.
 */
export function fireStage(round: Round | null, now: number, burn?: number): number {
  if (!round) return 0;
  const f = roundFraction(round, now);
  if (burn === undefined) return f < 1 / 3 ? 0 : f < 2 / 3 ? 1 : 2;
  const elapsed = f * round.minutes;
  return elapsed < burn / 2 ? 0 : elapsed < burn ? 1 : 2;
}

/** Houtstapel: klein, middel of groot bij zoveel hout. */
/** Fase van een houtstapel naar hoe vol hij zit: leeg, half, vol. */
export function pileStage(wood: number, cap = 30): number {
  const f = wood / cap;
  return f < 1 / 3 ? 0 : f < 1 ? 1 : 2;
}

// ---------------------------------------------------------------------------
// Opslag

export function serializeProgress(p: Progress): string {
  return JSON.stringify({ format: 'stadje-rust', version: 2, ...p });
}

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const KINDS: readonly TaskKind[] = ['bouwen', 'planten', 'kappen', 'pad', 'grond', 'verkennen'];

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
    ground: b.ground === 'water' ? 'water' : b.ground === 'gras' ? 'gras' : undefined,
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
      energy: isNum(raw.energy) && raw.energy > 0 ? Math.floor(raw.energy) : undefined,
      totalMinutes: isNum(raw.totalMinutes) && raw.totalMinutes >= 0 ? Math.floor(raw.totalMinutes) : 0,
      blueprints,
      nextBlueprint: isNum(raw.nextBlueprint) ? Math.max(1, Math.floor(raw.nextBlueprint)) : blueprints.length + 1,
      round:
        round && isNum(round.start) && isNum(round.minutes) && isNum(round.secondsPerMinute)
          ? {
            start: round.start,
            minutes: clampRoundMinutes(round.minutes),
            secondsPerMinute: round.secondsPerMinute > 0 ? round.secondsPerMinute : 60,
            ...(isNum(round.pause) && round.pause > 0 ? { pause: round.pause } : {}),
          }
          : null,
      result: null,
      needs: readNeeds(raw.needs),
    };
  } catch {
    return START_PROGRESS;
  }
}
