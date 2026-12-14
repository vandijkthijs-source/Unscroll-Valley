import { hex, hexKey, neighbors, parseHexKey } from '../hex';
import { itemAt, placeItem, validateMap } from '../map';
import { destinations } from '../routes';
import { deserializeMap, serializeMap } from '../serialize';
import { CAMP_RADIUS, forestCamp, grassField, growCamp } from '../starter';

it('het boskamp heeft één open plek met vuur, een groot bos en een doorlopende rivier', () => {
  const map = forestCamp();
  expect(validateMap(map)).toEqual([]);
  expect(map.cells.size).toBe(3 * CAMP_RADIUS * (CAMP_RADIUS + 1) + 1);
  expect(itemAt(map, hex(0, 0))?.type).toBe('kampvuur');
  expect(destinations(map)).toEqual([hex(0, 0)]);
  expect([...map.items.values()].filter(i => i.type === 'brug')).toHaveLength(0);
  expect([...map.items.values()].filter(i => /eik|els|linde/.test(i.type)).length).toBeGreaterThan(45);
  expect([...map.cells.values()].some(c => c.path)).toBe(false);
  const river = [...map.cells].filter(([, c]) => c.terrain.kind === 'water').map(([key]) => key);
  expect(river.length).toBeGreaterThan(2 * CAMP_RADIUS);
  const seen = new Set([river[0]]);
  for (const key of seen) {
    for (const h of neighbors(parseHexKey(key))) if (river.includes(hexKey(h))) seen.add(hexKey(h));
  }
  expect(seen.size).toBe(river.length);
  const loaded = deserializeMap(serializeMap(map));
  expect(loaded.ok).toBe(true);
  if (loaded.ok) expect(loaded.map.items.size).toBe(map.items.size);
});

it('laat een oud klein boskamp meegroeien en houdt wat er al lag', () => {
  const small = grassField(5);
  const grown = growCamp(small);
  expect(grown.cells.size).toBe(forestCamp().cells.size);
  expect(grown.items.size).toBeGreaterThan(100);
  for (const [key, cell] of small.cells) expect(grown.cells.get(key)).toEqual(cell);
  expect(validateMap(grown)).toEqual([]);
  expect(growCamp(grown)).toBe(grown);
});

it('laat de oevers vrij van bomen, struiken en keien, zodat er bruggen kunnen komen', () => {
  const map = forestCamp();
  const water = (h: { q: number; r: number }) => map.cells.get(hexKey(h))?.terrain.kind === 'water';
  const onShore = [...map.items.values()].filter(i => i.type !== 'kampvuur' && neighbors(i.anchor).some(water));
  expect(onShore).toEqual([]);
});

describe('oevers blijven vrij', () => {
  it('een oude kaart met een boom aan de oever: na het laden is hij weg', () => {
    const fresh = forestCamp();
    const shore = [...fresh.cells.entries()].find(([k, c]) => c.terrain.kind === 'gras'
      && !itemAtKey(fresh, k)
      && neighborsOfKey(k).some((n) => fresh.cells.get(n)?.terrain.kind === 'water'));
    expect(shore).toBeDefined();
    const [q, r] = shore![0].split(',').map(Number);
    const placed = placeItem(fresh, 'veldbloemen', { q, r });
    if (!placed.ok) throw new Error(placed.reason);
    expect(itemAt(growCamp(placed.map), { q, r })).toBeUndefined();
  });
});

function itemAtKey(map: ReturnType<typeof forestCamp>, k: string) {
  const [q, r] = k.split(',').map(Number);
  return itemAt(map, { q, r });
}
function neighborsOfKey(k: string) {
  const [q, r] = k.split(',').map(Number);
  return neighbors({ q, r }).map(hexKey);
}
