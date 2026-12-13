/**
 * Hexagonraster van Stadje.
 *
 * Flat-top hexen met axiale coördinaten (q, r). De afstand tussen twee
 * hexmiddens is 1 (de breedte van rand tot rand), zoals in de Blender-scènes.
 *
 * Vlakcoördinaten (u, v) zijn de Blender-wereld na 45 graden draaien:
 * hoekpunten liggen op 0, 60, 120 ... graden en de randen (richtingen) op
 * 30 + 60 * d graden. In three.js wordt (u, v) -> (x = u, z = -v).
 */

export type Hex = { readonly q: number; readonly r: number };

/** Richting 0..5, tegen de klok in, beginnend bij de rand op 30 graden. */
export type Dir = 0 | 1 | 2 | 3 | 4 | 5;

export const DIRS: readonly Dir[] = [0, 1, 2, 3, 4, 5];

export const DIR_OFFSETS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

/** Straal van hoekpunt tot midden. */
export const HEX_RADIUS = 1 / Math.sqrt(3);
/** Afstand van midden tot rand. */
export const HEX_APOTHEM = 0.5;

export function hex(q: number, r: number): Hex {
  // -0 normaliseren, zodat sleutels en vergelijkingen stabiel zijn
  return { q: q + 0, r: r + 0 };
}

export function hexKey(h: Hex): string {
  return `${h.q},${h.r}`;
}

export function parseHexKey(key: string): Hex {
  const [q, r] = key.split(',').map(Number);
  return hex(q, r);
}

export function hexEquals(a: Hex, b: Hex): boolean {
  return a.q === b.q && a.r === b.r;
}

export function addHex(a: Hex, b: Hex): Hex {
  return hex(a.q + b.q, a.r + b.r);
}

export function neighbor(h: Hex, d: Dir): Hex {
  return addHex(h, DIR_OFFSETS[d]);
}

export function neighbors(h: Hex): Hex[] {
  return DIRS.map((d) => neighbor(h, d));
}

export function opposite(d: Dir): Dir {
  return ((d + 3) % 6) as Dir;
}

export function rotateDir(d: number, steps: number): Dir {
  return ((((d + steps) % 6) + 6) % 6) as Dir;
}

/** Draai een axiale vector `steps` keer 60 graden tegen de klok in. */
export function rotateHex(h: Hex, steps: number): Hex {
  let q = h.q;
  let r = h.r;
  const n = ((steps % 6) + 6) % 6;
  for (let i = 0; i < n; i++) {
    const nq = -r;
    const nr = q + r;
    q = nq;
    r = nr;
  }
  return hex(q, r);
}

/** De richting d waarvoor neighbor(a, d) == b, of null als ze geen buren zijn. */
export function dirBetween(a: Hex, b: Hex): Dir | null {
  const dq = b.q - a.q;
  const dr = b.r - a.r;
  for (const d of DIRS) {
    if (DIR_OFFSETS[d].q === dq && DIR_OFFSETS[d].r === dr) return d;
  }
  return null;
}

export function hexDistance(a: Hex, b: Hex): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
}

export type Point = { readonly u: number; readonly v: number };

export function hexToPoint(h: Hex): Point {
  return { u: (Math.sqrt(3) / 2) * h.q, v: h.r + h.q / 2 };
}

export function hexRound(fq: number, fr: number): Hex {
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return hex(q, r);
}

export function pointToHex(p: Point): Hex {
  const q = (p.u * 2) / Math.sqrt(3);
  const r = p.v - q / 2;
  return hexRound(q, r);
}

/** Hoek (radialen) van het midden van rand d. */
export function dirAngle(d: number): number {
  return ((30 + 60 * d) * Math.PI) / 180;
}

/** Hoek (radialen) van hoekpunt i (tussen rand i-1 en rand i). */
export function cornerAngle(i: number): number {
  return ((60 * i) * Math.PI) / 180;
}

/** Alle hexen binnen een straal rond een midden (inclusief het midden). */
export function hexesInRadius(center: Hex, radius: number): Hex[] {
  const out: Hex[] = [];
  for (let q = -radius; q <= radius; q++) {
    for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
      out.push(hex(center.q + q, center.r + r));
    }
  }
  return out;
}
