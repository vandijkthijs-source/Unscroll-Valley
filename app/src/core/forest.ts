import { Hex, hexKey, neighbors, parseHexKey } from './hex';
import { Placed, StadMap, grass, isLand, itemAt, placeItem, removeItem, setTerrain } from './map';
import { explore } from './meeting';

export const TREES = ['zomereik', 'els', 'linde', 'jonge_eik', 'jonge_linde'] as const;
export type Tree = typeof TREES[number];
export type TreeSite = { type: Tree; anchor: Hex; rotation: number };
export type Cut = TreeSite;
export function isTree(type: string): type is Tree {
  return TREES.some(t => t === type);
}

export function mistBorder(map: StadMap): Hex[] {
  const rim = new Map<string, Hex>();
  for (const key of map.cells.keys()) {
    for (const h of neighbors(parseHexKey(key))) {
      if (!map.cells.has(hexKey(h))) rim.set(hexKey(h), h);
    }
  }
  return [...rim.values()];
}

// De zoekvolgorde is de loopafstand vanaf het vuur. Water zonder brug is een grens.
function nextWork(map: StadMap, camp: Placed) {
  let edge: Hex | undefined;
  for (const { at } of explore(map, camp.anchor).values()) {
    const occupied = itemAt(map, at);
    if (!isLand(map, at) || (occupied && occupied.id !== camp.id)) continue;
    for (const n of neighbors(at)) {
      const o = itemAt(map, n);
      if (o && isTree(o.type)) return { tree: o, edge: undefined };
      if (!edge && !map.cells.has(hexKey(n))) edge = n;
    }
  }
  return { tree: undefined, edge };
}

export function forestWork(map: StadMap, minutes: number, credit = 0) {
  const camp = [...map.items.values()].find(o => o.type === 'kampvuur');
  const cuts: Cut[] = [];
  const found: Hex[] = [];
  let remaining = credit + minutes;
  if (!camp) return { map, cuts, found, remaining: credit };
  while (remaining >= 10) {
    const { tree, edge } = nextWork(map, camp);
    if (tree && isTree(tree.type)) {
      const result = removeItem(map, tree.id);
      if (!result.ok) break;
      const cut = { type: tree.type, anchor: tree.anchor, rotation: tree.rotation };
      cuts.push(cut);
      const cells = new Map(result.map.cells);
      const key = hexKey(tree.anchor);
      cells.set(key, { ...cells.get(key)!, stump: { type: tree.type, rotation: tree.rotation } });
      map = { ...result.map, cells };
      remaining -= 10;
    } else if (edge && remaining >= 15) {
      // Twee aaneengesloten tegels, één open en één met een bestaande boom.
      const other = neighbors(edge).find(h => !map.cells.has(hexKey(h)));
      for (const h of other ? [edge, other] : [edge]) {
        const res = setTerrain(map, h, grass(h));
        if (!res.ok) continue;
        map = res.map;
        found.push(h);
        if (h === other) {
          const index = Math.abs(h.q * 13 + h.r * 7);
          const tree = placeItem(map, TREES[index % TREES.length], h, index % 6);
          if (tree.ok) map = tree.map;
        }
      }
      remaining -= 15;
    } else {
      if (!edge) remaining = 0;
      break;
    }
  }
  return { map, cuts, found, remaining };
}

// Stronken houden één terugblik stand en bezetten geen bouwplek.
export function clearOldStumps(map: StadMap): StadMap {
  if (![...map.cells.values()].some(c => c.stump)) return map;
  const cells = new Map(map.cells);
  for (const [k, c] of cells) if (c.stump) cells.set(k, { terrain: c.terrain, path: c.path });
  return { ...map, cells };
}
