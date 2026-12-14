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

const same = (a: Job, b: Job) => a.kind === b.kind && hexKey(a.at) === hexKey(b.at)
  && (a.kind !== 'knip' || (b.kind === 'knip' && hexKey(a.to) === hexKey(b.to)));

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
  return cell.terrain.kind !== job.change;
}

function nextJobAt(map: StadMap, at: Hex): Job | undefined {
  const here = (map.jobs ?? []).filter((j) => hexKey(j.at) === hexKey(at));
  return here.find((j) => valid(map, j)) ?? here[0];
}

/** De eerste klus die nog kan. */
export function nextJob(map: StadMap): Job | undefined {
  return (map.jobs ?? []).find((j) => valid(map, j));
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
    if (job.from) next = link(next, job.at, job.from);
    if (job.to) next = link(next, job.at, job.to);
    return { ok: true, map: withoutJob(next, job), changed: true, done: true };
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
  for (const job of [...(map.jobs ?? []), ...extra]) {
    if (job.kind !== 'pad') continue;
    const cell = cellAt(next, job.at);
    if (!cell || cell.terrain.kind !== 'gras' || itemAt(next, job.at)) continue;
    const fresh = !cellAt(map, job.at)?.path;
    if (!cell.path) {
      const res = placePath(next, job.at);
      if (!res.ok) continue;
      next = startLinks(res.map, job.at);
    }
    if (job.from) {
      next = link(next, job.at, job.from);
      arm(job.from, job.at);
    }
    if (job.to) {
      next = link(next, job.at, job.to);
      if (!fresh) arm(job.at, job.to);
    }
    if (fresh) cells.push({ h: job.at });
    else if (job.from) arm(job.at, job.from);
  }
  return { map: next, cells };
}

/** Laat de padklus op deze tegel ook aansluiten op `to` (een gebouw); is er geen klus, dan komt er een. */
export function jobTo(map: StadMap, at: Hex, to: Hex): StadMap {
  const jobs = map.jobs ?? [];
  const i = jobs.findIndex((j) => j.kind === 'pad' && hexKey(j.at) === hexKey(at));
  if (i >= 0) return { ...map, jobs: jobs.map((j, k) => (k === i ? { ...j, to } as Job : j)) };
  return { ...map, jobs: [...jobs, { kind: 'pad', at, to }] };
}
