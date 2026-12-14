/**
 * Bouwen in het spel: een nieuw gebouw begint als bouwplek en de bewoners bouwen het fase voor
 * fase af. Een afgebouwd gebouw kun je uitbouwen: dan gaat het via de verbouwing naar de
 * laatste fase. Welke fase "af" is staat in de catalogus (ready).
 */
import { ITEMS } from '../core/catalog';
import { doomed } from '../core/jobs';
import { Placed, StadMap, stageOf } from '../core/map';

/** Wordt hier nog aan gewerkt? Tussen bouwplek en af, of tussen af en uitgebouwd. */
export function underConstruction(item: Pick<Placed, 'type' | 'stage'>): boolean {
  const d = ITEMS[item.type];
  if (!d.stages || !d.work) return false;
  const s = stageOf(item);
  const ready = d.ready ?? 0;
  return s < ready || (s > ready && s < d.stages.length - 1);
}

/** Kan dit gebouw uitgebouwd worden (het is af en er zijn fases na "af")? */
export function upgradable(item: Pick<Placed, 'type' | 'stage'>): boolean {
  const d = ITEMS[item.type];
  if (!d.stages || !d.work) return false;
  return stageOf(item) === (d.ready ?? 0) && d.stages.length - 1 > (d.ready ?? 0);
}

/** Het eerste gebouw waar nog aan gewerkt wordt. */
export function nextSite(map: StadMap): Placed | undefined {
  // wat wordt afgebroken (core/jobs.ts) bouwen ze niet weer op
  for (const item of map.items.values()) if (underConstruction(item) && !doomed(map, item.id)) return item;
  return undefined;
}
