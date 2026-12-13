/**
 * Alle 64 buurcombinaties: voor elk masker bouwen we de buurt echt op de
 * kaart op en controleren we dat paden, rivieren, oevers, randen, bruggen
 * en deuren precies volgens dat masker aansluiten, van beide kanten.
 */
import {
  ALL_MASKS,
  SHAPE_NAMES,
  bankMask,
  canonicalize,
  edgeMask,
  hasDir,
  pathMask,
  popcount,
  rotateMask,
  shapeOf,
  waterMask,
} from '../autotile';
import { DIRS, hex, neighbor, opposite } from '../hex';
import { StadMap, WATER, emptyMap, grass, placeItem, placePath, setTerrain } from '../map';
import { field, okMap } from './helpers';

const C = hex(0, 0);

function withPaths(mask: number): StadMap {
  let map = okMap(placePath(field(2), C));
  for (const d of DIRS) if (hasDir(mask, d)) map = okMap(placePath(map, neighbor(C, d)));
  return map;
}

function withWater(mask: number, centerWater: boolean): StadMap {
  let map = field(2);
  if (centerWater) map = okMap(setTerrain(map, C, WATER));
  for (const d of DIRS) if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), WATER));
  return map;
}

describe('maskers en vormen', () => {
  it('er zijn precies 64 maskers en 14 vormen', () => {
    expect(ALL_MASKS).toHaveLength(64);
    const classes = new Set(ALL_MASKS.map((m) => canonicalize(m).canonical));
    expect(classes.size).toBe(14);
    expect(Object.keys(SHAPE_NAMES).map(Number).sort((a, b) => a - b)).toEqual(
      [...classes].sort((a, b) => a - b),
    );
  });

  it.each(ALL_MASKS)('masker %i draait terug uit zijn vorm', (mask) => {
    const { canonical, rotation, name } = shapeOf(mask);
    expect(name).toBeDefined();
    expect(rotateMask(canonical, rotation)).toBe(mask);
    expect(popcount(canonical)).toBe(popcount(mask));
    expect(rotateMask(mask, 6)).toBe(mask);
    // de vorm is de kleinste van alle draaiingen
    for (let k = 0; k < 6; k++) expect(rotateMask(mask, k)).toBeGreaterThanOrEqual(canonical);
  });
});

describe.each(ALL_MASKS)('buurcombinatie %i', (mask) => {
  it('pad: masker klopt en buren sluiten terug aan', () => {
    const map = withPaths(mask);
    expect(pathMask(map, C)).toBe(mask);
    for (const d of DIRS) {
      const back = hasDir(pathMask(map, neighbor(C, d)), opposite(d));
      expect(back).toBe(hasDir(mask, d));
    }
  });

  it('pad: de hele buurt gedraaid geeft het gedraaide masker', () => {
    for (let k = 1; k < 6; k++) {
      expect(pathMask(withPaths(rotateMask(mask, k)), C)).toBe(rotateMask(mask, k));
    }
  });

  it('rivier: water stroomt door naar waterburen, oevers liggen op het land', () => {
    const map = withWater(mask, true);
    expect(waterMask(map, C)).toBe(mask);
    expect(bankMask(map, C)).toBe(0); // water heeft zelf geen oever
    for (const d of DIRS) {
      const n = neighbor(C, d);
      const bank = bankMask(map, n);
      // een landbuur heeft precies aan onze kant een oever
      expect(hasDir(bank, opposite(d))).toBe(!hasDir(mask, d));
      // een waterbuur stroomt terug naar ons
      expect(hasDir(waterMask(map, n), opposite(d))).toBe(true);
    }
  });

  it('oever: een landhex krijgt oevers precies aan de waterkanten', () => {
    const map = withWater(mask, false);
    expect(bankMask(map, C)).toBe(mask);
    expect(pathMask(map, C)).toBe(0);
  });

  it('kaartrand: aarde tonen waar geen buur is', () => {
    let map = okMap(setTerrain(emptyMap(), C, grass(C)));
    for (const d of DIRS) {
      if (hasDir(mask, d)) map = okMap(setTerrain(map, neighbor(C, d), grass(neighbor(C, d))));
    }
    expect(edgeMask(map, C)).toBe(~mask & 63);
  });

  it.each([0, 1, 2])('brug (stand %i): sluit alleen via de landhoofden aan', (rot) => {
    let map = okMap(setTerrain(field(2), C, WATER));
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(placePath(map, neighbor(C, d)));
    map = okMap(placeItem(map, 'brug', C, rot));
    const ends = (1 << rot) | (1 << ((rot + 3) % 6));
    expect(pathMask(map, C)).toBe(mask & ends);
    for (const d of DIRS) {
      if (!hasDir(mask, d)) continue;
      expect(hasDir(pathMask(map, neighbor(C, d)), opposite(d))).toBe(hasDir(ends, d));
    }
  });

  it.each([0, 1, 2, 3, 4, 5])('gebouw met deur in richting %i: pad sluit alleen op de deur aan', (rot) => {
    let map = field(2);
    for (const d of DIRS) if (hasDir(mask, d)) map = okMap(placePath(map, neighbor(C, d)));
    map = okMap(placeItem(map, 'huis_trapgevel', C, rot));
    expect(pathMask(map, C)).toBe(mask & (1 << rot));
  });
});
