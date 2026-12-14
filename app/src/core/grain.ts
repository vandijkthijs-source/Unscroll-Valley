import { roomFor } from './fishing';
import { DIRS, Hex, neighbor, rotateDir } from './hex';
import { Placed, StadMap, cellAt, isReady, itemAt } from './map';
import { workRoutes } from './workRoute';

export function grainPlan(map: StadMap, starts: [Hex, Hex], id: string) {
  const field = map.items.get(id);
  if (field?.type !== 'graanakker') return null;
  const routes = workRoutes(map, starts, field.anchor);
  if (!routes) return null;
  const edge = routes[0][routes[0].length - 1];
  let delivery: { id: string; route: Hex[] } | undefined;
  for (const stall of map.items.values()) {
    if (stall.type !== 'voedsel' || !isReady(stall) || !roomFor(stall.food, 'graan')) continue;
    const route = workRoutes(map, [edge], stall.anchor)?.[0];
    if (route && (!delivery || route.length < delivery.route.length)) delivery = { id: stall.id, route };
  }
  return { routes, field, delivery };
}

export const grainStages = [0, 4, 8, 12] as const;
export const harvestEnd = 18;

// Eén buitenhek per aaneengesloten akker. Padopeningen gaan voor, anders krijgt
// de eerste tegel met een vrije voorkant de ingang. Richtingen zijn wereldvast.
const boundaries = new WeakMap<StadMap, Map<string, number>>();
export function fieldBoundary(map: StadMap, field: Placed) {
  let cache = boundaries.get(map);
  if (!cache) {
    cache = new Map();
    boundaries.set(map, cache);
  }
  const known = cache.get(field.id);
  if (known !== undefined) return known;
  const group = new Set([field]);
  const openings: Placed[] = [];
  let first: Placed | undefined;
  for (const tile of group) {
    let mask = 0;
    for (const d of DIRS) {
      const next = neighbor(tile.anchor, d);
      const other = itemAt(map, next);
      if (other?.type === 'graanakker') {
        group.add(other);
        continue;
      }
      mask |= 1 << d;
      if (d !== rotateDir(4, tile.rotation)) continue;
      if (cellAt(map, next)?.path) openings.push(tile);
      if (!other && cellAt(map, next)?.terrain.kind === 'gras' && (!first ||
          tile.anchor.q < first.anchor.q || (tile.anchor.q === first.anchor.q && tile.anchor.r < first.anchor.r))) first = tile;
    }
    cache.set(tile.id, mask);
  }
  if (!openings.length && first) openings.push(first);
  for (const tile of openings) {
    cache.set(tile.id, cache.get(tile.id)! | (1 << (6 + rotateDir(4, tile.rotation))));
  }
  return cache.get(field.id)!;
}
