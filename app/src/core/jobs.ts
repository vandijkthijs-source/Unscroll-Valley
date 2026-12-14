/**
 * Klussen: weghalen en tegels veranderen gebeurt niet meteen. De speler betaalt en zet een klus
 * op de kaart; de bewoners lopen erheen en doen het (App.tsx, render/work.ts). Klussen staan in
 * de kaart, zodat ze bewaard blijven en ongedaan maken ze gewoon annuleert.
 */
import { isTree } from './forest';
import { Hex, hexKey } from './hex';
import { Result, StadMap, WATER, advanceStage, cellAt, def, grass, itemAt, placePath, removeItem, removePath, setTerrain, stageOf } from './map';
import { connects } from './autotile';
import { cut, dirTo, link, startLinks } from './paths';

/** Wat je met een lege tegel kunt doen. */
export type TileChange = 'pad' | 'water' | 'gras';

export type Job =
  /** Het item dat op deze tegel staat weghalen. */
  | { readonly kind: 'weg'; readonly at: Hex }
  | { readonly kind: 'tegel'; readonly at: Hex; readonly change: TileChange }
  /** Een padtegel aanleggen, verbonden met de tegel ervoor in de keten (als die er is). */
  | { readonly kind: 'pad'; readonly at: Hex; readonly from?: Hex; readonly to?: Hex }
  /** De verbinding tussen deze padtegel en de buur `to` doorknippen. */
  | { readonly kind: 'knip'; readonly at: Hex; readonly to: Hex };

const sameHex = (a?: Hex, b?: Hex) => (a ? hexKey(a) : '') === (b ? hexKey(b) : '');
/** Een padklus is per verbinding: een tweede aansluiting op dezelfde tegel (lus, overlap) blijft bewaard. */
const same = (a: Job, b: Job) => a.kind === b.kind && hexKey(a.at) === hexKey(b.at)
  && (a.kind !== 'knip' || (b.kind === 'knip' && hexKey(a.to) === hexKey(b.to)))
  && (a.kind !== 'pad' || (b.kind === 'pad' && sameHex(a.from, b.from) && sameHex(a.to, b.to)));

/** Een klus erbij zetten. Dezelfde klus twee keer verandert niets. */
export function addJob(map: StadMap, job: Job): Result {
  const target = job.kind === 'weg' ? itemAt(map, job.at) : cellAt(map, job.at);
  if (!target) return { ok: false, reason: 'Hier is niets om te doen.' };
  const at = job.kind === 'weg' ? itemAt(map, job.at)!.anchor : job.at;
  const fixed = { ...job, at };
  const jobs = map.jobs ?? [];
  if (jobs.some((j) => same(j, fixed))) return { ok: true, map, changed: false };
  return { ok: true, map: { ...map, jobs: [...jobs, fixed] }, changed: true };
}

/** Staat er al een weghaalklus voor dit item? */
export function doomed(map: StadMap, id: string): boolean {
  const item = map.items.get(id);
  return !!item && (map.jobs ?? []).some((j) => j.kind === 'weg' && hexKey(j.at) === hexKey(item.anchor));
}

function valid(map: StadMap, job: Job): boolean {
  if (job.kind === 'weg') {
    const item = itemAt(map, job.at);
    return !!item && hexKey(item.anchor) === hexKey(job.at);
  }
  const cell = cellAt(map, job.at);
  if (!cell) return false;
  if (job.kind === 'pad') return cell.terrain.kind === 'gras' && !itemAt(map, job.at) && (!cell.path || !!job.from || !!job.to);
  if (job.kind === 'knip') {
    const d = dirTo(job.at, job.to);
    return d !== null && connects(map, job.at, d);
  }
  if (job.change === 'pad') return cell.path;
  // water blijft water (een oude klus uit een bewaard spel valt weg): alleen een brug brengt je erover
  if (job.change === 'gras' && cell.terrain.kind === 'water') return false;
  return cell.terrain.kind !== job.change;
}

/**
 * Een padklus wacht tot de tegel waar hij op aansluit zelf gelegd is, anders blijft één kant
 * van de verbinding leeg (een lus sluiten, een stuk over geplande tegels heen verlengen).
 */
function blocked(map: StadMap, job: Job): boolean {
  if (job.kind !== 'pad' || !job.from) return false;
  const from = job.from;
  return !cellAt(map, from)?.path && (map.jobs ?? []).some((j) => j.kind === 'pad' && hexKey(j.at) === hexKey(from) && valid(map, j));
}

const workable = (map: StadMap, j: Job) => valid(map, j) && !blocked(map, j);

function nextJobAt(map: StadMap, at: Hex): Job | undefined {
  const here = (map.jobs ?? []).filter((j) => hexKey(j.at) === hexKey(at));
  return here.find((j) => workable(map, j)) ?? here.find((j) => !valid(map, j));
}

/** De eerste klus die nog kan. */
export function nextJob(map: StadMap): Job | undefined {
  return (map.jobs ?? []).find((j) => workable(map, j));
}

function withoutJob(map: StadMap, job: Job): StadMap {
  const jobs = (map.jobs ?? []).filter((j) => !same(j, job) && valid(map, j));
  return { ...map, jobs: jobs.length ? jobs : undefined };
}

/**
 * Eén stap aan de klus op deze tegel. Een gebouw met bouwfases breken ze fase voor fase af;
 * al het andere is in één stap klaar. Een klus die niet meer kan, valt weg.
 */
export function workJob(map: StadMap, at: Hex, finish = false): Result & { done?: boolean } {
  const job = nextJobAt(map, at);
  if (!job) return { ok: true, map, changed: false };
  if (!valid(map, job)) return { ok: true, map: withoutJob(map, job), changed: true, done: true };
  if (job.kind === 'weg') {
    const item = itemAt(map, job.at)!;
    const d = def(item);
    if (!finish && d.stages && d.work && !isTree(item.type) && stageOf(item) > 0) {
      const res = advanceStage(map, item.id, -1);
      if (res.ok) return res;
    }
    const res = removeItem(map, item.id);
    return res.ok ? { ...res, map: withoutJob(res.map, job), done: true } : res;
  }
  if (job.kind === 'knip') return { ok: true, map: withoutJob(cut(map, job.at, job.to), job), changed: true, done: true };
  if (job.kind === 'pad') {
    let next = map;
    if (!cellAt(map, job.at)?.path) {
      const res = placePath(map, job.at);
      if (!res.ok) return { ok: true, map: withoutJob(map, job), changed: true, done: true };
      next = startLinks(res.map, job.at);
    }
    // alle aansluitingen die voor deze tegel gepland staan in één keer
    const mine = (map.jobs ?? []).filter((j) => j.kind === 'pad' && hexKey(j.at) === hexKey(job.at) && !blocked(map, j));
    for (const j of mine) {
      if (j.kind !== 'pad') continue;
      if (j.from) next = link(next, j.at, j.from);
      if (j.to) next = link(next, j.at, j.to);
    }
    return { ok: true, map: mine.reduce(withoutJob, next), changed: true, done: true };
  }
  const res =
    job.change === 'pad' ? removePath(map, job.at)
      : setTerrain(map, job.at, job.change === 'water' ? WATER : grass(job.at));
  // lukt het niet meer (er staat inmiddels iets), dan vervalt de klus
  if (!res.ok) return { ok: true, map: withoutJob(map, job), changed: true, done: true };
  return { ...res, map: withoutJob(res.map, job), done: true };
}

/**
 * Hoe de paden eruit komen te zien als alle padklussen (en `extra`) gedaan zijn: voor de voorvertoning.
 * Geeft de kaart en de tegels die er nieuw of anders uitzien.
 */
export function plannedPaths(map: StadMap, extra: readonly Job[] = []): { map: StadMap; cells: { h: Hex; mask?: number }[] } {
  let next = map;
  const cells: { h: Hex; mask?: number }[] = [];
  // van een bestaand pad alleen de nieuwe arm tonen, niet zijn oude verbindingen
  const arm = (h: Hex, toward: Hex) => {
    const d = dirTo(h, toward);
    if (d !== null && cellAt(map, h)?.path) cells.push({ h, mask: 1 << d });
  };
  const pads = [...(map.jobs ?? []), ...extra].filter((j) => j.kind === 'pad');
  // eerst alle tegels leggen, dan pas de verbindingen: een lus verwijst naar een tegel die later in de rij staat
  const placed = new Set<string>();
  for (const job of pads) {
    const cell = cellAt(next, job.at);
    if (!cell || cell.terrain.kind !== 'gras' || itemAt(next, job.at)) continue;
    if (!cell.path) {
      const res = placePath(next, job.at);
      if (!res.ok) continue;
      next = startLinks(res.map, job.at);
    }
    placed.add(hexKey(job.at));
  }
  for (const job of pads) {
    if (job.kind !== 'pad' || !placed.has(hexKey(job.at))) continue;
    const fresh = !cellAt(map, job.at)?.path;
    if (job.from) {
      next = link(next, job.at, job.from);
      arm(job.from, job.at);
    }
    if (job.to) {
      next = link(next, job.at, job.to);
      if (!fresh) arm(job.at, job.to);
    }
    if (fresh && !cells.some((c) => c.mask === undefined && hexKey(c.h) === hexKey(job.at))) cells.push({ h: job.at });
    else if (job.from) arm(job.at, job.from);
  }
  return { map: next, cells };
}

/** Een al betaalde tegel kan ook het startpunt van een volgende lijn zijn. */
export function hasPath(map: StadMap, at: Hex): boolean {
  return !!cellAt(map, at)?.path || !!map.jobs?.some(j => j.kind === 'pad' && sameHex(j.at, at));
}

/** Een verbinding telt in beide richtingen, ook voordat de bewoners hem leggen. */
export function hasConnection(map: StadMap, a: Hex, b: Hex): boolean {
  const d = dirTo(a, b);
  if (d === null) return false;
  return connects(map, a, d) || !!map.jobs?.some(j => j.kind === 'pad' && (
    (sameHex(j.at, a) && (sameHex(j.from, b) || sameHex(j.to, b))) ||
    (sameHex(j.at, b) && (sameHex(j.from, a) || sameHex(j.to, a)))
  ));
}
