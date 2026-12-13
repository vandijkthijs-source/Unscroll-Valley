/**
 * Wandelroutes voor de bewoners.
 *
 * Er wordt alleen gelopen over verbonden aansluitingen (zie autotile.connects):
 * pad naar pad, pad naar brug via een landhoofd, pad naar gebouw via de deur.
 * Een gebouw is een bestemming: je kunt er vertrekken of aankomen, maar er
 * niet doorheen lopen.
 */
import { connects } from './autotile';
import { DIRS, Hex, hexDistance, hexKey, neighbor } from './hex';
import { StadMap, def, isReady, itemAt } from './map';

function isDestination(map: StadMap, h: Hex): boolean {
  const item = itemAt(map, h);
  return !!item && def(item).walk === 'bestemming' && isReady(item);
}

/** Een graanakker sluit wel op het pad aan, maar je loopt er niet in. */
function canEnter(map: StadMap, h: Hex): boolean {
  const item = itemAt(map, h);
  // een bouwplek of steiger is nog geen bestemming en ook geen doorgang
  return !item || (def(item).walk !== 'nee' && isReady(item));
}

/** Kortste route van `from` naar `to` (inclusief beide), of null. */
export function findRoute(map: StadMap, from: Hex, to: Hex): Hex[] | null {
  const startKey = hexKey(from);
  const goalKey = hexKey(to);
  if (startKey === goalKey) return [from];

  const open: { h: Hex; f: number; g: number }[] = [{ h: from, f: hexDistance(from, to), g: 0 }];
  const came = new Map<string, Hex | null>([[startKey, null]]);
  const cost = new Map<string, number>([[startKey, 0]]);

  while (open.length > 0) {
    // kleine kaarten: lineair het beste kiezen is snel genoeg en voorspelbaar
    let bi = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bi].f || (open[i].f === open[bi].f && open[i].g > open[bi].g)) bi = i;
    }
    const { h, g } = open.splice(bi, 1)[0];
    const k = hexKey(h);
    if (k === goalKey) return rebuild(came, h);
    if (g > (cost.get(k) ?? Infinity)) continue;
    // door een gebouw lopen mag niet, behalve als je er vertrekt
    if (k !== startKey && isDestination(map, h)) continue;

    for (const d of DIRS) {
      if (!connects(map, h, d)) continue;
      const n = neighbor(h, d);
      if (!canEnter(map, n)) continue;
      const nk = hexKey(n);
      const ng = g + 1;
      if (ng < (cost.get(nk) ?? Infinity)) {
        cost.set(nk, ng);
        came.set(nk, h);
        open.push({ h: n, g: ng, f: ng + hexDistance(n, to) });
      }
    }
  }
  return null;
}

function rebuild(came: Map<string, Hex | null>, end: Hex): Hex[] {
  const out: Hex[] = [end];
  let cur = came.get(hexKey(end));
  while (cur) {
    out.push(cur);
    cur = came.get(hexKey(cur));
  }
  return out.reverse();
}

/** Alle gebouwen (ankers) die vanaf `from` te voet bereikbaar zijn. */
export function reachableDestinations(map: StadMap, from: Hex): Hex[] {
  const out: Hex[] = [];
  const seen = new Set<string>([hexKey(from)]);
  const queue: Hex[] = [from];
  while (queue.length > 0) {
    const h = queue.shift()!;
    const k = hexKey(h);
    if (k !== hexKey(from) && isDestination(map, h)) {
      out.push(h);
      continue;
    }
    for (const d of DIRS) {
      if (!connects(map, h, d)) continue;
      const n = neighbor(h, d);
      if (!canEnter(map, n)) continue;
      const nk = hexKey(n);
      if (!seen.has(nk)) {
        seen.add(nk);
        queue.push(n);
      }
    }
  }
  return out;
}

/** Alle gebouwen op de kaart (ankers), in vaste volgorde. */
export function destinations(map: StadMap): Hex[] {
  return [...map.items.values()]
    .filter((i) => def(i).walk === 'bestemming' && isReady(i))
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((i) => i.anchor);
}
