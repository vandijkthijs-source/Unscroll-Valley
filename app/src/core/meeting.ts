import { DIRS, Hex, hexKey, neighbor, opposite } from './hex';
import { Placed, StadMap, abutmentsOf, connectorsOf, isLand, isReady, itemAt } from './map';

export type Order = 'Praat' | 'Kampvuur';

// Bij een opdracht mogen de bewoners ook over vrij gras. Een kamp is een eindpunt.
export function explore(map: StadMap, start: Hex, blocked?: string) {
  const queue = [start];
  const seen = new Map([[hexKey(start), { at: start, parent: null as Hex | null, steps: 0 }]]);
  for (const h of queue) {
    const item = itemAt(map, h);
    if (item && (item.id === blocked || (item.type === 'brug' && !isReady(item)))) continue;
    if (item && item.type !== 'brug' && h !== start) continue;
    for (const d of DIRS) {
      if (item && !connectorsOf(item).includes(d)) continue;
      const n = neighbor(h, d);
      if (seen.has(hexKey(n))) continue;
      const next = itemAt(map, n);
      if (next) {
        if (next.id === blocked || !isReady(next)) continue;
        if (next.type !== 'brug' && next.type !== 'kampvuur') continue;
        if (!connectorsOf(next).includes(opposite(d))) continue;
      } else if (!isLand(map, n)) continue;
      seen.set(hexKey(n), { at: n, parent: h, steps: seen.get(hexKey(h))!.steps + 1 });
      queue.push(n);
    }
  }
  return seen;
}

export function meetingRoutes(map: StadMap, starts: [Hex, Hex], order: Order): Hex[][] | null {
  const areas = starts.map(h => explore(map, h));
  let best = Infinity;
  let goal: Hex | undefined;
  for (const [key, a] of areas[0]) {
    const b = areas[1].get(key);
    if (!b) continue;
    const item = itemAt(map, a.at);
    if (order === 'Kampvuur' ? item?.type !== 'kampvuur' : !!item) continue;
    const score = Math.max(a.steps, b.steps) + 0.1 * (a.steps + b.steps);
    if (score < best) {
      best = score;
      goal = a.at;
    }
  }
  if (!goal) return null;
  const target = goal;
  return areas.map(area => {
    const route: Hex[] = [];
    for (let h: Hex | null = target; h; h = area.get(hexKey(h))!.parent) route.push(h);
    return route.reverse();
  });
}

// De doelbrug telt ook bij een terugblik op een afgebouwde brug niet als oversteek.
export function bridgeWorkSide(map: StadMap, bridge: Placed, starts: readonly Hex[]): 0 | 1 | null {
  if (!starts.length || bridge.type !== 'brug') return null;
  const banks = abutmentsOf(bridge);
  const areas = starts.map(h => explore(map, h, bridge.id));
  let best = Infinity;
  let side: 0 | 1 | null = null;
  for (const i of [0, 1] as const) {
    const bank = banks[i];
    if (!isLand(map, bank) || itemAt(map, bank)) continue;
    const steps = areas.map(area => area.get(hexKey(bank))?.steps ?? Infinity);
    const score = Math.max(...steps) + 0.1 * steps.reduce((sum, n) => sum + n, 0);
    if (score < best) {
      best = score;
      side = i;
    }
  }
  return side;
}
