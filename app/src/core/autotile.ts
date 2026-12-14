/**
 * Automatisch aansluiten van paden, rivieren, oevers en kaartranden.
 *
 * Elke hex heeft zes buren, dus elke aansluiting is een 6-bits masker
 * (bit d = er is aansluiting in richting d): 64 combinaties. Onder draaiing
 * vallen die in 14 vormen uiteen. De weergave tekent rechtstreeks vanuit het
 * masker; deze module bepaalt het masker en de vorm.
 */
import { DIRS, Dir, Hex, hexKey, neighbor, opposite } from './hex';
import { StadMap, cellAt, connectorsOf, itemAt } from './map';

export type Mask = number; // 0..63

export const ALL_MASKS: readonly Mask[] = Array.from({ length: 64 }, (_, i) => i);

export function hasDir(mask: Mask, d: Dir): boolean {
  return (mask & (1 << d)) !== 0;
}

export function maskFromDirs(dirs: Iterable<Dir>): Mask {
  let m = 0;
  for (const d of dirs) m |= 1 << d;
  return m;
}

export function dirsOf(mask: Mask): Dir[] {
  return DIRS.filter((d) => hasDir(mask, d));
}

export function popcount(mask: Mask): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

/** Draai een masker `steps` keer 60 graden tegen de klok in. */
export function rotateMask(mask: Mask, steps: number): Mask {
  const k = ((steps % 6) + 6) % 6;
  return ((mask << k) | (mask >> (6 - k))) & 63;
}

/**
 * De kleinste draaiing van het masker en het aantal stappen waarmee de
 * vorm terug naar het masker draait: rotateMask(canonical, rotation) === mask.
 */
export function canonicalize(mask: Mask): { canonical: Mask; rotation: number } {
  let best = mask;
  let rotation = 0;
  for (let k = 1; k < 6; k++) {
    const r = rotateMask(mask, -k);
    if (r < best) {
      best = r;
      rotation = k;
    }
  }
  return { canonical: best, rotation };
}

/** De 14 vormen, met namen zoals een tegelzetter ze zou noemen. */
export const SHAPE_NAMES: Readonly<Record<number, string>> = {
  0b000000: 'los',
  0b000001: 'eindpunt',
  0b000011: 'scherpe bocht',
  0b000101: 'ruime bocht',
  0b001001: 'recht',
  0b000111: 'waaier',
  0b001011: 'zijtak links',
  0b001101: 'zijtak rechts',
  0b010101: 'drieweg',
  0b001111: 'brede waaier',
  0b010111: 'vork',
  0b011011: 'dubbele bocht',
  0b011111: 'bijna rond',
  0b111111: 'plein',
};

export function shapeOf(mask: Mask): { name: string; canonical: Mask; rotation: number } {
  const { canonical, rotation } = canonicalize(mask);
  return { name: SHAPE_NAMES[canonical], canonical, rotation };
}

// ---------------------------------------------------------------------------
// Verbindingen op de kaart

/**
 * Biedt deze hex een aansluiting voor het padennet in richting d?
 * Een pad sluit naar alle kanten aan; een gebouw alleen via de deur;
 * een brug alleen naar zijn twee landhoofden.
 */
export function isOpen(map: StadMap, h: Hex, d: Dir): boolean {
  const cell = cellAt(map, h);
  if (!cell) return false;
  const item = itemAt(map, h);
  if (item) {
    if (hexKey(item.anchor) !== hexKey(h)) return false;
    return connectorsOf(item).includes(d);
  }
  if (!cell.path) return false;
  return cell.links === undefined || (cell.links & (1 << d)) !== 0;
}

/** Twee hexen zijn verbonden als ze allebei naar elkaar open zijn. */
export function connects(map: StadMap, h: Hex, d: Dir): boolean {
  return isOpen(map, h, d) && isOpen(map, neighbor(h, d), opposite(d));
}

export function pathMask(map: StadMap, h: Hex): Mask {
  let m = 0;
  for (const d of DIRS) if (connects(map, h, d)) m |= 1 << d;
  return m;
}

function neighborMask(map: StadMap, h: Hex, test: (n: Hex) => boolean): Mask {
  let m = 0;
  for (const d of DIRS) if (test(neighbor(h, d))) m |= 1 << d;
  return m;
}

/** Waterhex: in welke richtingen stroomt het water door? */
export function waterMask(map: StadMap, h: Hex): Mask {
  return neighborMask(map, h, (n) => cellAt(map, n)?.terrain.kind === 'water');
}

/** Landhex: aan welke kanten ligt een oever (grenst aan water)? */
export function bankMask(map: StadMap, h: Hex): Mask {
  if (cellAt(map, h)?.terrain.kind !== 'gras') return 0;
  return waterMask(map, h);
}

/** Aan welke kanten houdt de kaart op (zijkant van de aarde tonen)? */
export function edgeMask(map: StadMap, h: Hex): Mask {
  return neighborMask(map, h, (n) => !cellAt(map, n));
}
