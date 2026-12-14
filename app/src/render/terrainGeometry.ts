/**
 * Procedurele terreingeometrie: gras, oevers, water, paden, erven en de aarden
 * zijkant van de kaart. Alles wordt rechtstreeks uit de 6-bits maskers
 * (autotile.ts) opgebouwd, zodat elke buurcombinatie naadloos aansluit.
 *
 * De oever volgt het profiel van de grastegels in de Molenwaard: vanaf de
 * waterkant zakt het gras in drie banden (groen, donkergroen, zand) naar het
 * waterpeil. Banden van naburige tegels komen op exact dezelfde punten uit,
 * omdat ze allemaal op lijnen evenwijdig aan de randen van de waterhex liggen.
 *
 * Coördinaten: vlak (u, v) met hoogte h. Uitvoer in three.js-assen:
 * x = u, y = h, z = -v.
 */
import { bankMask, edgeMask, hasDir, pathMask } from '../core/autotile';
import { DIRS, Dir, Hex, dirAngle, hexKey, hexToPoint, rotateDir } from '../core/hex';
import { StadMap, cellAt, def, itemAt } from '../core/map';
import { PALETTE, Rgb, linear } from './palette';

export const WATER_LEVEL = -0.108;
export const GROUND_BOTTOM = -0.38;
export const PATH_HALF_WIDTH = 0.1;
export const PATH_BORDER = 0.03;
export const PATH_HEIGHT = 0.006;

type Level = { readonly d: number; readonly h: number; readonly col: string | 'WEIDE' };

/** Gewone rand: gras tot vlak bij de rand, dan een smalle zoom. */
const PLAIN: readonly Level[] = [
  { d: 0.489, h: 0, col: 'WEIDE' },
  { d: 0.5, h: 0, col: PALETTE.zoom4 },
];

/** Oever: de banden uit de Molenwaard-tegels (Weide, Meer6, Zoom0, Meer8). */
export const BANK: readonly Level[] = [
  { d: 0.408, h: 0, col: 'WEIDE' },
  { d: 0.417, h: 0, col: 'WEIDE' },
  { d: 0.443, h: -0.026, col: PALETTE.meer6 },
  { d: 0.462, h: -0.072, col: PALETTE.zoom0 },
  { d: 0.5, h: -0.115, col: PALETTE.meer8 },
];

export type P3 = { u: number; v: number; h: number };

export class MeshData {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];

  get triangleCount(): number {
    return this.position.length / 9;
  }

  /** Driehoek; `hint` is de kant waar de voorkant naartoe moet wijzen (three-assen). */
  tri(a: P3, b: P3, c: P3, ca: Rgb, cb: Rgb = ca, cc: Rgb = ca, hint: [number, number, number] = [0, 1, 0]) {
    const A = [a.u, a.h, -a.v];
    let B = [b.u, b.h, -b.v];
    let C = [c.u, c.h, -c.v];
    let cB = cb;
    let cC = cc;
    let n = cross(sub(B, A), sub(C, A));
    const len = Math.hypot(n[0], n[1], n[2]);
    if (len < 1e-12) return; // ontaard
    if (n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0) {
      [B, C] = [C, B];
      [cB, cC] = [cC, cB];
      n = [-n[0], -n[1], -n[2]];
    }
    n = [n[0] / len, n[1] / len, n[2] / len];
    this.position.push(...A, ...B, ...C);
    this.normal.push(...n, ...n, ...n);
    this.color.push(...ca, ...cB, ...cC);
  }

  quad(a: P3, b: P3, c: P3, d: P3, col: Rgb, hint?: [number, number, number], colBottom?: Rgb) {
    const cb = colBottom ?? col;
    this.tri(a, b, c, col, col, cb, hint);
    this.tri(a, c, d, col, cb, cb, hint);
  }
}

function sub(a: number[], b: number[]) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross(a: number[], b: number[]) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

// ---------------------------------------------------------------------------
// Lijnen en hoekpunten

function normalOf(e: number): [number, number] {
  const a = dirAngle(e);
  return [Math.cos(a), Math.sin(a)];
}

/** Snijpunt van de lijnen n_e . p = de en n_f . p = df. */
function intersect(e: number, de: number, f: number, df: number): { u: number; v: number } {
  const [a1, b1] = normalOf(e);
  const [a2, b2] = normalOf(f);
  const det = a1 * b2 - b1 * a2;
  return { u: (de * b2 - b1 * df) / det, v: (a1 * df - de * a2) / det };
}

function levelOnNeighbor(eBank: boolean, i: number, fBank: boolean): number {
  if (eBank === fBank) return i;
  if (eBank) return i === 0 ? 0 : 1; // oever tegen gewone rand
  return i; // gewone rand tegen oever: 0 -> 0, 1 -> 1
}

type CellFrame = { center: { u: number; v: number }; bank: number };

function profile(frame: CellFrame, e: number): readonly Level[] {
  return hasDir(frame.bank, e as Dir) ? BANK : PLAIN;
}

/** Punt van niveau i van rand e, in de hoek met rand f (f = e +- 1). */
export function cornerPoint(frame: CellFrame, e: number, i: number, f: number): P3 {
  const eBank = hasDir(frame.bank, ((e + 6) % 6) as Dir);
  const fBank = hasDir(frame.bank, ((f + 6) % 6) as Dir);
  const pe = eBank ? BANK : PLAIN;
  const pf = fBank ? BANK : PLAIN;
  const p = intersect(e, pe[i].d, f, pf[levelOnNeighbor(eBank, i, fBank)].d);
  return { u: frame.center.u + p.u, v: frame.center.v + p.v, h: pe[i].h };
}

function at(frame: CellFrame, dist: number, angle: number, h: number): P3 {
  return { u: frame.center.u + dist * Math.cos(angle), v: frame.center.v + dist * Math.sin(angle), h };
}

// ---------------------------------------------------------------------------
// Onderdelen per hex

function grassTop(out: MeshData, frame: CellFrame, weide: Rgb, rim?: Rgb) {
  const c: P3 = { ...frame.center, h: 0 };
  for (let e = 0; e < 6; e++) {
    const levels = profile(frame, e);
    out.tri(c, cornerPoint(frame, e, 0, e - 1), cornerPoint(frame, e, 0, e + 1), weide);
    for (let i = 1; i < levels.length; i++) {
      const col = levels[i].col === 'WEIDE' ? weide : levels === PLAIN && rim ? rim : linear(levels[i].col);
      out.quad(
        cornerPoint(frame, e, i - 1, e - 1),
        cornerPoint(frame, e, i - 1, e + 1),
        cornerPoint(frame, e, i, e + 1),
        cornerPoint(frame, e, i, e - 1),
        col,
      );
    }
  }
}

function waterTop(out: MeshData, frame: CellFrame) {
  const c: P3 = { ...frame.center, h: WATER_LEVEL };
  const mid = linear(PALETTE.beek1);
  const rim = linear(PALETTE.beek0);
  const R = 1 / Math.sqrt(3);
  for (let i = 0; i < 6; i++) {
    const a = at(frame, R, (i * Math.PI) / 3, WATER_LEVEL);
    const b = at(frame, R, ((i + 1) * Math.PI) / 3, WATER_LEVEL);
    out.tri(c, a, b, mid, rim, rim);
  }
}

/** Bovenrand van de zijkant langs rand e: hoekpunten plus eventuele oeverpunten. */
export function skirtTopline(frame: CellFrame, e: number, water: boolean): P3[] {
  if (water) {
    const R = 1 / Math.sqrt(3);
    return [at(frame, R, (e * Math.PI) / 3, WATER_LEVEL), at(frame, R, ((e + 1) * Math.PI) / 3, WATER_LEVEL)];
  }
  const line: P3[] = [];
  const prev = (e + 5) % 6;
  const next = (e + 1) % 6;
  if (hasDir(frame.bank, prev as Dir)) {
    for (let i = BANK.length - 1; i >= 2; i--) line.push(cornerPoint(frame, prev, i, e));
  }
  line.push(cornerPoint(frame, e, PLAIN.length - 1, e - 1));
  line.push(cornerPoint(frame, e, PLAIN.length - 1, e + 1));
  if (hasDir(frame.bank, next as Dir)) {
    for (let i = 2; i < BANK.length; i++) line.push(cornerPoint(frame, next, i, e));
  }
  return line;
}

function skirt(out: MeshData, frame: CellFrame, e: number, water: boolean) {
  const [nx, ny] = normalOf(e);
  const hint: [number, number, number] = [nx, 0, -ny];
  const top = skirtTopline(frame, e, water);
  const bands: { to: (h: number) => number; col: Rgb; colTop?: (p: P3) => Rgb }[] = water
    ? [
        { to: () => -0.26, col: linear(PALETTE.meer9) },
        { to: () => GROUND_BOTTOM, col: linear(PALETTE.laag4) },
      ]
    : [
        {
          to: (h) => h - 0.045,
          col: linear(PALETTE.laag0),
          colTop: (p) => (p.h < -0.001 ? linear(PALETTE.meer8) : linear(PALETTE.laag0)),
        },
        { to: () => -0.2, col: linear(PALETTE.laag5) },
        { to: () => GROUND_BOTTOM, col: linear(PALETTE.laag4) },
      ];
  for (let s = 0; s + 1 < top.length; s++) {
    let a = top[s];
    let b = top[s + 1];
    for (const band of bands) {
      const a2 = { ...a, h: Math.min(a.h, band.to(a.h)) };
      const b2 = { ...b, h: Math.min(b.h, band.to(b.h)) };
      const ca = band.colTop ? band.colTop(a) : band.col;
      const cb = band.colTop ? band.colTop(b) : band.col;
      out.tri(a, b, b2, ca, cb, band.col, hint);
      out.tri(a, b2, a2, ca, band.col, band.col, hint);
      a = a2;
      b = b2;
    }
  }
}

function disc(out: MeshData, frame: CellFrame, radius: number, h: number, col: Rgb, segments = 14) {
  const c: P3 = { ...frame.center, h };
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    out.tri(c, at(frame, radius, a0, h), at(frame, radius, a1, h), col);
  }
}

function arm(out: MeshData, frame: CellFrame, d: Dir, from: number, to: number, half: number, h: number, col: Rgb, blendIntoSoil = false) {
  const a = dirAngle(d);
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const px = -uy * half;
  const py = ux * half;
  const p = (dist: number, side: number): P3 => ({
    u: frame.center.u + ux * dist + px * side,
    v: frame.center.v + uy * dist + py * side,
    h,
  });
  if (blendIntoSoil) {
    // De twee lagen krijgen aan de binnenkant dezelfde kleur als de open plek.
    const soil = linear(PALETTE.erf0);
    const left = p(from, -0.85), right = p(from, 0.85);
    out.tri(left, p(to, -1), p(to, 1), soil, col, col);
    out.tri(left, p(to, 1), right, soil, col, soil);
  } else {
    out.quad(p(from, -1), p(to, -1), p(to, 1), p(from, 1), col);
  }
}

// Contour van de studietegel v04 in stappen van 15 graden, na de 45° exportrotatie.
const clearingRadii = [0.277,0.305,0.296,0.341,0.322,0.365,0.36,0.33,0.346,0.3,0.315,0.288,0.321,0.299,0.323,0.293,0.339,0.366,0.35,0.37,0.31,0.324,0.283,0.297];
const wornEdge = [0.014, 0.024, 0.010, 0.018, 0.012];

function clearingGround(out: MeshData, frame: CellFrame, rotation: number, mask: number) {
  const soil = linear(PALETTE.erf0);
  const edge = linear(PALETTE.oogst6);
  const center = { ...frame.center, h: 0.002 };
  const ring = clearingRadii.map((r, i) => {
    const angle = (i + rotation * 4) * Math.PI / 12;
    return {
      inner: at(frame, r - wornEdge[i % wornEdge.length], angle, center.h),
      outer: at(frame, r, angle, center.h),
    };
  });
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    out.tri(center, a.inner, b.inner, soil);
    out.quad(a.inner, a.outer, b.outer, b.inner, edge);
  });
  if (mask) pathNetwork(out, frame, mask, 0.225, false, true);
}

/** Waar eindigt een padarm? Op de rand, of vóór de oever bij een brug. */
export function armEnd(bank: number, d: Dir): number {
  return hasDir(bank, d) ? BANK[0].d - 0.008 : 0.5;
}

function pathNetwork(out: MeshData, frame: CellFrame, mask: number, start: number, isolated: boolean, blendIntoSoil = false, tint?: string) {
  const layers: [number, number, Rgb][] = [
    [PATH_HALF_WIDTH + PATH_BORDER, PATH_HEIGHT - 0.002, linear(tint ?? PALETTE.oogst7)],
    [PATH_HALF_WIDTH, PATH_HEIGHT, linear(tint ?? PALETTE.oogst8)],
  ];
  for (const [half, h, col] of layers) {
    if (isolated) {
      disc(out, frame, half + 0.06, h, col);
      continue;
    }
    if (start === 0) disc(out, frame, half, h, col);
    for (const d of DIRS) {
      if (hasDir(mask, d)) arm(out, frame, d, start, armEnd(frame.bank, d), half, h, col, blendIntoSoil);
    }
  }
}

function yard(out: MeshData, frame: CellFrame) {
  const col = linear(PALETTE.erf0);
  const c: P3 = { ...frame.center, h: 0.002 };
  const pts: P3[] = [];
  for (let k = 0; k < 6; k++) {
    for (const off of [-11, 11]) {
      const ang = ((60 * k + off) * Math.PI) / 180;
      pts.push(at(frame, 0.455, ang, 0.002));
    }
  }
  for (let i = 0; i < pts.length; i++) out.tri(c, pts[i], pts[(i + 1) % pts.length], col);
}

// ---------------------------------------------------------------------------
// Hele kaart

export type TerrainBuffers = { land: MeshData; water: MeshData };

export function buildCell(map: StadMap, h: Hex, land: MeshData, water: MeshData) {
  const cell = cellAt(map, h);
  if (!cell) return;
  const frame: CellFrame = { center: hexToPoint(h), bank: bankMask(map, h) };
  const isWater = cell.terrain.kind === 'water';
  const item = itemAt(map, h);
  if (isWater) {
    waterTop(water, frame);
  } else if (item?.type === 'graanakker') {
    // akkergrond, zoals de Haver5-tegels onder het graan in de Molenwaard
    const soil = linear(PALETTE.haver5);
    grassTop(land, frame, soil, soil);
  } else {
    grassTop(land, frame, linear(PALETTE.weide[cell.terrain.variant]));
  }

  const edges = edgeMask(map, h);
  for (const e of DIRS) if (hasDir(edges, e)) skirt(land, frame, e, isWater);

  if (isWater) return;
  if (item?.type === 'graanakker' && hexKey(item.anchor) === hexKey(h)) {
    // zandpaadje in de hekopening, als er een pad op aansluit
    const gate = rotateDir(def(item).connectors[0], item.rotation);
    const from = 0.38;
    if (hasDir(pathMask(map, h), gate)) {
      arm(land, frame, gate, from, 0.5, PATH_HALF_WIDTH + PATH_BORDER, PATH_HEIGHT - 0.002, linear(PALETTE.oogst7));
      arm(land, frame, gate, from + 0.02, 0.5, PATH_HALF_WIDTH, PATH_HEIGHT, linear(PALETTE.oogst8));
    }
    return;
  }
  if (item?.type === 'kampvuur' || item?.type === 'houtstapel' || item?.type === 'steenstapel') {
    clearingGround(land, frame, item.rotation, pathMask(map, h));
    return;
  }
  if (item) {
    if (def(item).yard && hexKey(item.anchor) === hexKey(h)) {
      yard(land, frame);
      const mask = pathMask(map, h);
      // De open kraam heeft rondom toegang, ook zonder pad aan de voorkant.
      if (item.type === 'voedsel') {
        pathNetwork(land, frame, mask, .245, false, true);
        return;
      }
      const door = rotateDir(def(item).connectors[0] ?? 0, item.rotation);
      // Deurpad tot de rand bij een aansluiting, anders een stoepje.
      if (hasDir(mask, door)) {
        pathNetwork(land, frame, mask, 0.2, false);
      } else {
        arm(land, frame, door, 0.2, 0.36, PATH_HALF_WIDTH + PATH_BORDER, PATH_HEIGHT - 0.002, linear(PALETTE.oogst7));
        arm(land, frame, door, 0.2, 0.34, PATH_HALF_WIDTH, PATH_HEIGHT, linear(PALETTE.oogst8));
      }
    }
    return;
  }
  if (cell.path) {
    const mask = pathMask(map, h);
    pathNetwork(land, frame, mask, 0, mask === 0);
  }
}

/**
 * Voorvertoning van paden (render/PathPreview.tsx): het padennet van deze tegels zoals het in `map`
 * zou liggen. Met `mask` alleen die armen (knippen), met `tint` in een eigen kleur.
 */
export function buildPathGhost(map: StadMap, cells: readonly { h: Hex; mask?: number; tint?: string }[]): MeshData {
  const out = new MeshData();
  for (const { h, mask, tint } of cells) {
    if (!cellAt(map, h)?.path) continue;
    const frame: CellFrame = { center: hexToPoint(h), bank: bankMask(map, h) };
    const m = mask ?? pathMask(map, h);
    pathNetwork(out, frame, m, mask === undefined ? 0 : 0.06, mask === undefined && m === 0, false, tint);
  }
  return out;
}

export function buildTerrain(map: StadMap): TerrainBuffers {
  const land = new MeshData();
  const water = new MeshData();
  for (const key of map.cells.keys()) {
    const [q, r] = key.split(',').map(Number);
    buildCell(map, { q, r }, land, water);
  }
  return { land, water };
}
