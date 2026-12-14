/**
 * "Bekijk bouwen": speelt bij één item de bouwfases af, van bouwplek tot de huidige
 * (of afgebouwde) fase, met de bewoners aan het werk. Daarna staat het item weer zoals het was.
 * Alleen weergave: de kaart verandert niet.
 */
import { isTree } from '../core/forest';
import { ITEMS } from '../core/catalog';
import { Placed, stageOf } from '../core/map';

/** Seconden per fase tijdens het afspelen, en hoe lang het eindbeeld blijft staan. */
export const STEP_SECONDS = 2.5;
export const HOLD_SECONDS = 1.5;

type Running = { id: string; start: number; last: number };

let running: Running | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();
let clock: () => number = () => Date.now() / 1000;

function notify() {
  listeners.forEach((fn) => fn());
}

/** Laatste fase die het afspelen laat zien: de huidige, maar minstens "af". */
export function finalStage(item: Pick<Placed, 'type' | 'stage'>): number {
  return Math.max(stageOf(item), ITEMS[item.type].ready ?? 0);
}

/** Fase op tijdstip t seconden na de start, of null als het afspelen voorbij is. */
export function stageAt(t: number, last: number): number | null {
  if (t < 0) return 0;
  const stage = Math.floor(t / STEP_SECONDS);
  if (stage < last) return stage;
  return t < last * STEP_SECONDS + HOLD_SECONDS ? last : null;
}

// Los van de opgeslagen fases voor vuur, voorraad en gewassen.
let assemblies = new Map<string, Placed>();
export const activeAssemblies = () => assemblies;

export function startAssembly(item: Placed) {
  if (ITEMS[item.type].work || isTree(item.type)) return;
  assemblies = new Map(assemblies).set(item.id, { ...item });
  notify();
}

export function finishAssembly(run: Placed) {
  if (assemblies.get(run.id) !== run) return;
  assemblies = new Map(assemblies);
  assemblies.delete(run.id);
  notify();
}

export function startBuildPreview(item: Placed) {
  if (!ITEMS[item.type].stages || !ITEMS[item.type].work) return startAssembly(item);
  running = { id: item.id, start: clock(), last: finalStage(item) };
  timer ??= setInterval(() => {
    if (running && stageAt(clock() - running.start, running.last) === null) stopBuildPreview();
    else notify();
  }, 100);
  notify();
}

export function stopBuildPreview() {
  running = null;
  if (timer) clearInterval(timer);
  timer = null;
  notify();
}

export function subscribeBuildPreview(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Fases die het rusten tijdelijk toont (vuur brandt op, steiger groeit, stapel groeit).
 * Alleen weergave; de kaart zelf verandert pas als de ronde is afgerond.
 */
let overrides: ReadonlyMap<string, number> = new Map();

export function setStageOverrides(next: ReadonlyMap<string, number>) {
  const same = next.size === overrides.size && [...next].every(([id, s]) => overrides.get(id) === s);
  if (same) return;
  overrides = next;
  notify();
}

/** Fase die het afspelen of het rusten nu toont voor dit item, of null voor de gewone fase. */
export function previewStage(id: string): number | null {
  if (running && running.id === id) return stageAt(clock() - running.start, running.last);
  return overrides.get(id) ?? null;
}

/** Of de bewoners nu aan het werk te zien zijn bij dit item (tijdens afspelen of rusten: tot het af is). */
export function showsWork(item: Pick<Placed, 'type' | 'stage'>, shown: number, previewing: boolean): boolean {
  const d = ITEMS[item.type];
  if (!d.work) return false;
  // tijdens het afspelen werken ze tot het huis af is (of tijdens het uitbouwen); anders alleen in de werkfases
  const ready = d.ready ?? 0;
  const last = (d.stages?.length ?? 1) - 1;
  return previewing ? shown < ready || (shown > ready && shown < last) : d.work.stages.includes(shown);
}

/** Alleen voor tests. */
export function setBuildPreviewClock(fn: () => number) {
  clock = fn;
}
