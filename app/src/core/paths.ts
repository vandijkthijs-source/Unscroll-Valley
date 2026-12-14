/**
 * Paden met eigen verbindingen. Een padtegel met `links` (6 bits, één per kant) sluit alleen aan
 * op de buren die je er zelf aan legt; zonder `links` (oude paden en het bouwlab) sluit hij overal aan.
 * Een gebouw of brug dat je naast zo'n pad zet, sluit één keer aan op de padtegel voor zijn deur (linkDoors).
 */
import { Dir, DIRS, Hex, hexDistance, hexKey, neighbor, opposite } from './hex';
import { Placed, StadMap, cellAt, connectorsOf } from './map';

export const ALL_LINKS = 0b111111;

/** In welke richting ligt b vanaf a (alleen buren)? */
export function dirTo(a: Hex, b: Hex): Dir | null {
  return DIRS.find((d) => hexKey(neighbor(a, d)) === hexKey(b)) ?? null;
}

function withLinks(map: StadMap, h: Hex, edit: (links: number) => number): StadMap {
  const cell = cellAt(map, h);
  if (!cell?.path) return map;
  const links = edit(cell.links ?? ALL_LINKS);
  if (links === (cell.links ?? ALL_LINKS) && cell.links !== undefined) return map;
  const cells = new Map(map.cells);
  cells.set(hexKey(h), { ...cell, links });
  return { ...map, cells };
}

/** Een nieuw gelegd pad begint los: zonder verbindingen. */
export function startLinks(map: StadMap, h: Hex): StadMap {
  return withLinks(map, h, () => 0);
}

/** Verbind twee buurtegels (alleen padtegels met eigen verbindingen veranderen). */
export function link(map: StadMap, a: Hex, b: Hex): StadMap {
  const d = dirTo(a, b);
  if (d === null) return map;
  let next = map;
  if (cellAt(next, a)?.links !== undefined) next = withLinks(next, a, (l) => l | (1 << d));
  // (b mag ook een gebouw zijn: dat heeft geen padverbindingen)
  if (cellAt(next, b)?.links !== undefined) next = withLinks(next, b, (l) => l | (1 << opposite(d)));
  return next;
}

/** Knip de verbinding tussen twee buurtegels door. */
export function cut(map: StadMap, a: Hex, b: Hex): StadMap {
  const d = dirTo(a, b);
  if (d === null) return map;
  const next = withLinks(map, a, (l) => l & ~(1 << d));
  return withLinks(next, b, (l) => l & ~(1 << opposite(d)));
}

/** Een rechte lijn van hexen van a naar b (zonder a, met b). */
export function hexLine(a: Hex, b: Hex): Hex[] {
  const n = hexDistance(a, b);
  const out: Hex[] = [];
  const ac = { x: a.q, z: a.r, y: -a.q - a.r };
  const bc = { x: b.q, z: b.r, y: -b.q - b.r };
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    // klein duwtje zodat we op randen consequent één kant kiezen
    const x = ac.x + (bc.x - ac.x) * t + 1e-6, y = ac.y + (bc.y - ac.y) * t + 2e-6, z = ac.z + (bc.z - ac.z) * t - 3e-6;
    let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
    const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dy > dz) ry = -rx - rz;
    else rz = -rx - ry;
    out.push({ q: rx || 0, r: rz || 0 }); // Math.round kan -0 opleveren
  }
  return out;
}

/** Een nieuw (of verplaatst) gebouw sluit aan op de padtegels voor zijn deuren. */
export function linkDoors(map: StadMap, item: Pick<Placed, 'type' | 'anchor' | 'rotation'>): StadMap {
  let next = map;
  for (const d of connectorsOf(item)) next = link(next, neighbor(item.anchor, d), item.anchor);
  return next;
}
