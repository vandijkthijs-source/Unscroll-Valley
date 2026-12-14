/**
 * Route voor een ploeg naar zijn taak: naar een vrije tegel naast de schaduw, zodat ze
 * ernaast staan te werken (een bouwplek of boom zelf kun je niet op).
 */
import { Hex, hexKey, neighbors } from './hex';
import { StadMap, isLand, itemAt } from './map';
import { explore } from './meeting';

export function workRoutes(map: StadMap, starts: readonly Hex[], site: Hex): Hex[][] | null {
  const areas = starts.map((h) => explore(map, h));
  let best = Infinity;
  let goal: Hex | undefined;
  for (const n of neighbors(site)) {
    if (!isLand(map, n) || itemAt(map, n)) continue;
    const steps = areas.map((a) => a.get(hexKey(n))?.steps ?? Infinity);
    const score = Math.max(...steps) + 0.1 * steps.reduce((s, x) => s + x, 0);
    if (score < best) {
      best = score;
      goal = n;
    }
  }
  if (!goal || best === Infinity) return null;
  const target = goal;
  return areas.map((area) => {
    const route: Hex[] = [];
    for (let h: Hex | null = target; h; h = area.get(hexKey(h))!.parent) route.push(h);
    return route.reverse();
  });
}
