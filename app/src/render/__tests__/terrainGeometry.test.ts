/**
 * Zichtbaar correct aansluiten, voor alle 64 buurcombinaties: geen gaten,
 * geen overlap en naadloze overgangen naar de buren.
 */
import { ALL_MASKS, hasDir } from '../../core/autotile';
import { DIRS, Dir, Hex, dirAngle, hex, hexToPoint, neighbor, opposite } from '../../core/hex';
import { StadMap, WATER, emptyMap, grass, placeItem, placePath, setTerrain } from '../../core/map';
import { field, okMap } from '../../core/__tests__/helpers';
import {
  BANK,
  MeshData,
  PATH_HALF_WIDTH,
  PATH_HEIGHT,
  WATER_LEVEL,
  buildCell,
  buildTerrain,
} from '../terrainGeometry';

const C = hex(0, 0);
const HEX_AREA = Math.sqrt(3) / 2;
const EPS = 1e-6;

type V = { u: number; v: number; h: number };

function vertices(m: MeshData): V[] {
  const out: V[] = [];
  for (let i = 0; i < m.position.length; i += 3) {
    out.push({ u: m.position[i], v: -m.position[i + 2], h: m.position[i + 1] });
  }
  return out;
}

function cellMesh(map: StadMap, h: Hex) {
  const land = new MeshData();
  const water = new MeshData();
  buildCell(map, h, land, water);
  return { land, water };
}

/** Geprojecteerde oppervlakte van alle naar boven gerichte driehoeken (zonder pad). */
function topArea(m: MeshData, maxHeight = 0.0005): number {
  let area = 0;
  const p = m.position;
  for (let i = 0; i < p.length; i += 9) {
    if (p[i + 1] > maxHeight || p[i + 4] > maxHeight || p[i + 7] > maxHeight) continue;
    const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
    const signed = ((bx - ax) * (cz - az) - (cx - ax) * (bz - az)) / 2;
    const ny = m.normal[i + 1];
    if (ny > 0.05) area += Math.abs(signed);
  }
  return area;
}

const fix = (x: number) => (Math.abs(x) < 5e-6 ? 0 : x).toFixed(5);
const key = (p: V) => `${fix(p.u)},${fix(p.v)},${fix(p.h)}`;

/** Punten op de gedeelde rand van h en zijn buur in richting d. */
function onBoundary(points: V[], h: Hex, d: number): Set<string> {
  const c = hexToPoint(h);
  const a = dirAngle(d);
  const out = new Set<string>();
  for (const p of points) {
    const dist = (p.u - c.u) * Math.cos(a) + (p.v - c.v) * Math.sin(a);
    if (Math.abs(dist - 0.5) < EPS) out.add(key(p));
  }
  return out;
}

describe.each(ALL_MASKS)('geometrie bij masker %i', (mask) => {
  it('padarmen eindigen precies op de randmiddens van de buren', () => {
    let map = okMap(placePath(field(2), C));
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(placePath(map, neighbor(C, d)));
    const fill = vertices(cellMesh(map, C).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS);
    expect(fill.length).toBeGreaterThan(0);
    for (const d of DIRS) {
      const a = dirAngle(d);
      const reach = Math.max(...fill.map((p) => p.u * Math.cos(a) + p.v * Math.sin(a)));
      if (hasDir(mask, d)) {
        expect(reach).toBeCloseTo(0.5, 9);
        // de buur tekent zijn arm terug naar exact dezelfde twee punten
        const mine = onBoundary(fill, C, d);
        const n = neighbor(C, d);
        const theirs = onBoundary(
          vertices(cellMesh(map, n).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS),
          n,
          opposite(d),
        );
        expect(mine.size).toBe(2);
        expect([...mine].sort()).toEqual([...theirs].sort());
      } else {
        // geen pad in de buurt van dit randmidden (schuine buurarmen komen tot ~0.34)
        expect(reach).toBeLessThan(0.4);
        const mid = { u: 0.5 * Math.cos(a), v: 0.5 * Math.sin(a) };
        expect(fill.every((p) => Math.hypot(p.u - mid.u, p.v - mid.v) > 0.2)).toBe(true);
      }
    }
  });

  it('padbreedte is overal gelijk', () => {
    let map = okMap(placePath(field(2), C));
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(placePath(map, neighbor(C, d)));
    const fill = vertices(cellMesh(map, C).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS);
    for (const d of DIRS) {
      if (!hasDir(mask, d)) continue;
      const a = dirAngle(d);
      const end = fill.filter((p) => Math.abs(p.u * Math.cos(a) + p.v * Math.sin(a) - 0.5) < EPS);
      const side = end.map((p) => -p.u * Math.sin(a) + p.v * Math.cos(a)).sort((x, y) => x - y);
      expect(side[0]).toBeCloseTo(-PATH_HALF_WIDTH, 9);
      expect(side[side.length - 1]).toBeCloseTo(PATH_HALF_WIDTH, 9);
    }
  });

  it('grasbovenkant met oevers dekt de hex zonder gaten of overlap', () => {
    let map = field(2);
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), WATER));
    const { land } = cellMesh(map, C);
    expect(topArea(land)).toBeCloseTo(HEX_AREA, 9);
  });

  it('oevers zakken alleen aan de waterkanten, tot onder het waterpeil', () => {
    let map = field(2);
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), WATER));
    const pts = vertices(cellMesh(map, C).land);
    const low = pts.filter((p) => p.h < -EPS);
    if (mask === 0) {
      expect(low).toHaveLength(0);
      return;
    }
    expect(Math.min(...pts.map((p) => p.h))).toBeCloseTo(BANK[BANK.length - 1].h, 9);
    expect(BANK[BANK.length - 1].h).toBeLessThan(WATER_LEVEL);
    for (const p of low) {
      const inBankZone = DIRS.some(
        (d) => hasDir(mask, d) && p.u * Math.cos(dirAngle(d)) + p.v * Math.sin(dirAngle(d)) > BANK[1].d - EPS,
      );
      expect(inBankZone).toBe(true);
    }
  });

  it('oevers van naburige landtegels sluiten naadloos op elkaar aan', () => {
    // water op de maskerplekken rond het midden; alle landparen in de buurt vergelijken
    let map = field(3);
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), WATER));
    const cells = [C, ...DIRS.map((d) => neighbor(C, d))];
    for (const a of cells) {
      if (map.cells.get(`${a.q},${a.r}`)?.terrain.kind !== 'gras') continue;
      const pa = vertices(cellMesh(map, a).land);
      for (const d of DIRS) {
        const b = neighbor(a, d);
        if (map.cells.get(`${b.q},${b.r}`)?.terrain.kind !== 'gras') continue;
        const pb = vertices(cellMesh(map, b).land);
        const sa = [...onBoundary(pa, a, d)].filter((k) => Number(k.split(',')[2]) < -EPS).sort();
        const sb = [...onBoundary(pb, b, opposite(d))].filter((k) => Number(k.split(',')[2]) < -EPS).sort();
        expect(sa).toEqual(sb);
      }
    }
  });

  it('water: elke waterhex is één vlak op waterpeil, ongeacht de buren', () => {
    let map = okMap(setTerrain(field(2), C, WATER));
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), WATER));
    const { water } = cellMesh(map, C);
    expect(topArea(water, 0)).toBeCloseTo(HEX_AREA, 9);
    for (const p of vertices(water)) expect(p.h).toBeCloseTo(WATER_LEVEL, 12);
  });

  it('kaartrand: aarde precies op de randen zonder buur, van hoek tot hoek', () => {
    let map = okMap(setTerrain(emptyMap(), C, grass(C)));
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), grass(neighbor(C, d))));
    const { land } = cellMesh(map, C);
    // wanddriehoeken: (bijna) verticale normaal
    const walls: { centroid: V; pts: V[] }[] = [];
    const pts = vertices(land);
    for (let i = 0; i < pts.length; i += 3) {
      if (Math.abs(land.normal[i * 3 + 1]) > 0.1) continue;
      const tri = pts.slice(i, i + 3);
      walls.push({
        pts: tri,
        centroid: { u: (tri[0].u + tri[1].u + tri[2].u) / 3, v: (tri[0].v + tri[1].v + tri[2].v) / 3, h: 0 },
      });
    }
    for (const d of DIRS) {
      const a = dirAngle(d);
      const onEdge = walls.filter(
        (w) => Math.abs(w.centroid.u * Math.cos(a) + w.centroid.v * Math.sin(a) - 0.5) < EPS,
      );
      if (hasDir(mask, d)) {
        expect(onEdge).toHaveLength(0);
      } else {
        expect(Math.min(...onEdge.flatMap((w) => w.pts.map((p) => p.h)))).toBeCloseTo(-0.38, 9);
        const along = onEdge.flatMap((w) => w.pts).map((p) => -p.u * Math.sin(a) + p.v * Math.cos(a));
        expect(Math.min(...along)).toBeCloseTo(-0.5 / Math.sqrt(3), 9);
        expect(Math.max(...along)).toBeCloseTo(0.5 / Math.sqrt(3), 9);
      }
    }
  });
});

describe('geometrie van bijzondere plekken', () => {
  it('padarm naar een brug stopt voor de oever', () => {
    let map = okMap(setTerrain(field(2), C, WATER));
    const end = neighbor(C, 0);
    map = okMap(placePath(map, end));
    map = okMap(placeItem(map, 'brug', C, 0));
    const fill = vertices(cellMesh(map, end).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS);
    const c = hexToPoint(end);
    const a = dirAngle(3);
    const reach = Math.max(...fill.map((p) => (p.u - c.u) * Math.cos(a) + (p.v - c.v) * Math.sin(a)));
    expect(reach).toBeLessThan(BANK[0].d);
    expect(reach).toBeGreaterThan(0.35);
  });

  it('gebouw: erf plus deurpad tot de rand als er een pad aansluit', () => {
    let map = okMap(placePath(field(2), neighbor(C, 2)));
    map = okMap(placeItem(map, 'bakkerij', C, 2));
    const fill = vertices(cellMesh(map, C).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS);
    const a = dirAngle(2);
    expect(Math.max(...fill.map((p) => p.u * Math.cos(a) + p.v * Math.sin(a)))).toBeCloseTo(0.5, 9);
  });

  it('onder een graanakker ligt bruine akkergrond, daarbuiten gras', () => {
    const { linear, PALETTE } = jest.requireActual('../palette');
    const map = okMap(placeItem(field(2), 'graanakker', C, 0));
    const soil = linear(PALETTE.haver5);
    const colorsOf = (h: Hex) => {
      const m = cellMesh(map, h).land;
      const out = new Set<string>();
      for (let i = 0; i < m.color.length; i += 3) out.add(m.color.slice(i, i + 3).join(','));
      return out;
    };
    for (const h of [hex(-1, 0), hex(-1, 1)]) expect(colorsOf(h).has(soil.join(','))).toBe(false);
    expect(colorsOf(C).has(soil.join(','))).toBe(true);
    expect(colorsOf(hex(1, 0)).has(soil.join(','))).toBe(false);
  });

  it.each([0, 1, 2, 3, 4, 5])('graanakker (stand %i): pad loopt door tot in de hekopening', (rot) => {
    const gate = ((4 + rot) % 6) as 0;
    let map = okMap(placePath(field(3), neighbor(C, gate)));
    map = okMap(placeItem(map, 'graanakker', C, rot));
    const fill = vertices(cellMesh(map, C).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS);
    const mine = onBoundary(fill, C, gate);
    const n = neighbor(C, gate);
    const theirs = onBoundary(
      vertices(cellMesh(map, n).land).filter((p) => Math.abs(p.h - PATH_HEIGHT) < EPS),
      n,
      opposite(gate),
    );
    expect(mine.size).toBe(2);
    expect([...mine].sort()).toEqual([...theirs].sort());
  });

  describe.each(['kampvuur', 'houtstapel', 'steenstapel'] as const)('%s', type => {
    it.each([0, 1, 2, 3, 4, 5])('stand %i: aarde op gras met naadloze padaansluitingen', (rot) => {
      let map = field(3);
      const open = (type === 'kampvuur' ? [0, 2, 3, 5] : [0, 1, 2, 3, 4, 5]).map((d) => ((d + rot) % 6) as Dir);
      const grassTile = cellMesh(map, C).land;
      map = okMap(placeItem(map, type, C, rot));
      const clearing = cellMesh(map, C).land;
      expect(clearing.color.slice(0, grassTile.color.length)).toEqual(grassTile.color);
      const earth = vertices(clearing).filter(p => p.h > EPS);
      expect(earth.length).toBeGreaterThan(0);
      expect(earth.every(p => p.h < PATH_HEIGHT && Math.hypot(p.u, p.v) <= 0.371)).toBe(true);
      for (const d of open) map = okMap(placePath(map, neighbor(C, d)));
      const fill = (h: Hex) => vertices(cellMesh(map, h).land).filter(p => Math.abs(p.h - PATH_HEIGHT) < EPS);
      const top = fill(C);
      for (const d of open) {
        const n = neighbor(C, d);
        const mine = onBoundary(top, C, d);
        expect(mine.size).toBe(2);
        expect([...mine].sort()).toEqual([...onBoundary(fill(n), n, opposite(d))].sort());
      }
      expect(Math.min(...top.map(p => Math.hypot(p.u, p.v)))).toBeCloseTo(Math.hypot(0.225, PATH_HALF_WIDTH * 0.85), 5);
    });
  });

  it('het hele startdorp bouwt zonder ontaarde driehoeken', () => {
    const { starterVillage } = jest.requireActual('../../core/starter');
    const { land, water } = buildTerrain(starterVillage());
    for (const m of [land, water]) {
      expect(m.position.length % 9).toBe(0);
      expect(m.position.every(Number.isFinite)).toBe(true);
      expect(m.normal.every(Number.isFinite)).toBe(true);
    }
    expect(land.triangleCount).toBeGreaterThan(1000);
  });
});

it.each(DIRS)('voedselkraam stand %i sluit ook op één enkel zijpad aan', rotation => {
  const base = okMap(placeItem(field(2), 'voedsel', C, rotation));
  for (const d of DIRS) {
    const n = neighbor(C, d);
    const map = okMap(placePath(base, n));
    const top = (h: Hex) => vertices(cellMesh(map, h).land).filter(p => Math.abs(p.h - PATH_HEIGHT) < EPS);
    const mine = onBoundary(top(C), C, d);
    expect(mine.size).toBe(2);
    expect([...mine].sort()).toEqual([...onBoundary(top(n), n, opposite(d))].sort());
    expect(onBoundary(top(C), C, opposite(d)).size).toBe(0);
  }
});
