import { DIRS, Hex, hexKey, neighbor } from './hex';
import { StadMap, cellAt, isWater, itemAt } from './map';
import { explore } from './meeting';

export const emptyFood = { vis: 0, graan: 0, brood: 0 };

export function storeFood(map: StadMap, id: string, food: typeof emptyFood): StadMap {
  const item = map.items.get(id);
  if (item?.type !== 'voedsel') return map;
  return { ...map, items: new Map(map.items).set(id, { ...item, food }) };
}

function route(area: ReturnType<typeof explore>, target: Hex) {
  const path: Hex[] = [];
  for (let h: Hex | null = target; h; h = area.get(hexKey(h))!.parent) path.push(h);
  return path.reverse();
}

// De kortste gezamenlijke tocht met een vrije oever én een vrije losplek naast de kraam.
export function fishingPlan(map: StadMap, starts: [Hex, Hex], id: string) {
  const stall = map.items.get(id);
  if (stall?.type !== 'voedsel') return null;
  // Lage veldbloemen laten de vissers passeren. Bomen en gebouwen blijven obstakels.
  const walkable = { ...map, items: new Map([...map.items].filter(([, i]) => i.type !== 'veldbloemen')) };
  const [a, b] = starts.map(h => explore(walkable, h));
  let best = Infinity;
  let plan: { water: Hex; routes: Hex[][]; delivery: Hex[]; stall: Hex; id: string } | null = null;
  for (const dir of DIRS) {
    const drop = neighbor(stall.anchor, dir);
    if (!a.has(hexKey(drop)) || itemAt(map, drop)) continue;
    const back = explore(walkable, drop);
    for (const [key, bank] of back) {
      const first = a.get(key), second = b.get(key);
      if (!first || !second || itemAt(map, bank.at)) continue;
      // Bij vergelijkbare looptijd krijgt een aangesloten pad voorrang boven gras.
      const score = Math.max(first.steps, second.steps) + bank.steps - (cellAt(map, drop)?.path ? 1.25 : 0);
      if (score >= best) continue;
      const water = DIRS.map(d => neighbor(bank.at, d)).find(h => isWater(map, h) && !itemAt(map, h));
      if (!water) continue;
      best = score;
      plan = { water, routes: [route(a, bank.at), route(b, bank.at)],
        delivery: route(back, bank.at).reverse(), stall: stall.anchor, id };
    }
  }
  return plan;
}
