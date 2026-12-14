import { Hex, hex, hexesInRadius } from '../hex';
import { Result, StadMap, emptyMap, grass, placeItem, setTerrain } from '../map';

/** Haal de kaart uit een geslaagd resultaat, of laat de test falen. */
export function okMap(res: Result): StadMap {
  if (!res.ok) throw new Error(`Verwacht gelukt, maar: ${res.reason}`);
  return res.map;
}

export function field(radius = 3, center: Hex = hex(0, 0)): StadMap {
  let map = emptyMap();
  for (const h of hexesInRadius(center, radius)) map = okMap(setTerrain(map, h, grass(h)));
  return map;
}

/** Kleine voorspelbare toevalsgenerator (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Houtstapels aan de rand, zodat er genoeg hout past (30 per stapel). */
export function withPiles(map: StadMap, at: readonly Hex[]): StadMap {
  for (const h of at) map = okMap(placeItem(map, 'houtstapel', h));
  return map;
}
