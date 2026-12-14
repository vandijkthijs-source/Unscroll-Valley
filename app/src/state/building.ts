/**
 * Bouwen in het spel: een nieuw gebouw begint als bouwplek en de bewoners bouwen het fase voor
 * fase af. Een afgebouwd gebouw kun je uitbouwen: dan gaat het via de verbouwing naar de
 * laatste fase. Welke fase "af" is staat in de catalogus (ready).
 */
import { upgradeCost } from './energy';
import { ITEMS } from '../core/catalog';
import { doomed } from '../core/jobs';
import { Placed, StadMap, isReady, stageOf } from '../core/map';

/** Wordt hier nog aan gewerkt? Tussen bouwplek en af, of tussen af en uitgebouwd. */
export function underConstruction(item: Pick<Placed, 'type' | 'stage'>): boolean {
  const d = ITEMS[item.type];
  if (!d.stages || !d.work) return false;
  const s = stageOf(item);
  const ready = d.ready ?? 0;
  return s < ready || (s > ready && s < d.stages.length - 1);
}

export const HOUSE_PILES = ['houtstapel', 'steenstapel'] as const;

export function missingPiles(map: StadMap | undefined, type: Placed['type']) {
  if (type !== 'sprokkelhut' && type !== 'lindenhuisje') return [];
  const items = map ? [...map.items.values()] : [];
  return HOUSE_PILES.filter(pile => !items.some(i =>
    i.type === pile && isReady(i) && map && !doomed(map, i.id)));
}

type Upgrade = {
  name: string;
  cost: number;
  type: Placed['type'];
  stage?: number;
};

// Alle woningen delen dezelfde tegel en deurrichting. De bestaande verbouwfase
// van het Lindenhuisje en de brug wordt door buildStep afgemaakt.
export function nextUpgrade(item: Pick<Placed, 'type' | 'stage'>): Upgrade | undefined {
  const stage = stageOf(item);
  if (item.type === 'sprokkelhut') {
    return { name: 'Lindenhuisje', type: 'lindenhuisje', stage: 4, cost: upgradeCost('lindenhuisje') };
  }
  if (item.type === 'lindenhuisje' && stage === 4) {
    return { name: 'Groter Lindenhuis', type: item.type, stage: 5, cost: upgradeCost(item.type) };
  }
  if (item.type === 'lindenhuisje' && stage === 6) {
    return { name: 'Groot huis', type: 'huis_trapgevel', cost: upgradeCost('huis_trapgevel') };
  }
  if (item.type === 'brug' && stage === 4) {
    return { name: 'Lantaarnbrug', type: item.type, stage: 5, cost: upgradeCost(item.type) };
  }
}

export function upgradable(item: Pick<Placed, 'type' | 'stage'>): boolean {
  return !!nextUpgrade(item);
}

/** Het eerste gebouw waar nog aan gewerkt wordt. */
export function nextSite(map: StadMap): Placed | undefined {
  // wat wordt afgebroken (core/jobs.ts) bouwen ze niet weer op
  for (const item of map.items.values()) if (underConstruction(item) && !doomed(map, item.id)) return item;
  return undefined;
}
