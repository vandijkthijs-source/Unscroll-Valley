import { roomFor } from './fishing';
import { isReady, StadMap } from './map';
import { fishingStalls } from './needs';

export type Production = { order: 'Bakken' | 'Graan' | 'Vissen'; id: string };

// Wissel werkplekken af, ook als de vorige route geblokkeerd bleek.
export function productionJobs(map: StadMap, focusing: boolean): Production[] {
  const jobs: Production[] = [];
  const items = [...map.items.values()].filter(isReady);
  const stalls = items.filter(i => i.type === 'voedsel');
  if (!stalls.length) return jobs;
  if (!focusing) {
    if (stalls.some(i => roomFor(i.food, 'brood') && (i.food?.graan ?? 0) >= 2)) {
      for (const i of items) if (i.type === 'molen') jobs.push({ order: 'Bakken', id: i.id });
    }
    if (stalls.some(i => roomFor(i.food, 'graan'))) {
      for (const i of items) if (i.type === 'graanakker') jobs.push({ order: 'Graan', id: i.id });
    }
  }
  for (const stall of fishingStalls(map)) {
    if (roomFor(stall.food, 'vis', 1)) jobs.push({ order: 'Vissen', id: stall.id });
  }
  return jobs;
}
