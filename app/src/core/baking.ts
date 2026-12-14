import { roomFor } from './fishing';
import { Hex, hexKey, neighbor, neighbors, rotateDir } from './hex';
import { StadMap, itemAt, isLand, isReady } from './map';
import { explore } from './meeting';

function path(area: ReturnType<typeof explore>, end: Hex) {
  const route: Hex[] = [];
  for (let h: Hex | null = end; h; h = area.get(hexKey(h))!.parent) route.push(h);
  return route.reverse();
}

// Dezelfde kraam voor ophalen en afleveren. De molen is alleen via de voordeur toegankelijk.
export function bakingPlan(map: StadMap, starts: [Hex, Hex], id: string) {
  const mill = map.items.get(id);
  if (mill?.type !== 'molen' || !isReady(mill)) return null;
  const door = neighbor(mill.anchor, rotateDir(0, mill.rotation));
  if (!isLand(map, door) || itemAt(map, door)) return null;
  const fromMill = explore(map, door);
  const areas = starts.map(h => explore(map, h));
  let best = Infinity;
  let plan: { mill: typeof mill; stall: typeof mill; routes: Hex[][]; toMill: Hex[] } | null = null;
  for (const stall of map.items.values()) {
    if (stall.type !== 'voedsel' || !roomFor(stall.food, 'brood') || (stall.food?.graan ?? 0) < 2) continue;
    for (const edge of neighbors(stall.anchor)) {
      const key = hexKey(edge);
      const back = fromMill.get(key);
      if (!back || itemAt(map, edge)) continue;
      const score = back.steps * 2 + Math.max(...areas.map(area => area.get(key)?.steps ?? Infinity));
      if (score >= best) continue;
      best = score;
      plan = { mill, stall, routes: areas.map(area => path(area, edge)), toMill: path(fromMill, edge).reverse() };
    }
  }
  return plan;
}
