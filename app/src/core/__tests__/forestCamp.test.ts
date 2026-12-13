import { hex, hexKey, neighbors, parseHexKey } from '../hex';
import { itemAt, validateMap } from '../map';
import { destinations } from '../routes';
import { deserializeMap, serializeMap } from '../serialize';
import { forestCamp } from '../starter';

it('het boskamp heeft één open plek met vuur, bos en een doorlopende rivier', () => {
  const map = forestCamp();
  expect(validateMap(map)).toEqual([]);
  expect(map.cells.size).toBe(91);
  expect(itemAt(map, hex(0, 0))?.type).toBe('kampvuur');
  expect(destinations(map)).toEqual([hex(0, 0)]);
  expect([...map.items.values()].filter(i => i.type === 'brug')).toHaveLength(0);
  expect([...map.items.values()].filter(i => /eik|els|linde/.test(i.type)).length).toBeGreaterThan(45);
  expect([...map.cells.values()].some(c => c.path)).toBe(false);
  const river = [...map.cells].filter(([, c]) => c.terrain.kind === 'water').map(([key]) => key);
  expect(river).toHaveLength(10);
  const seen = new Set([river[0]]);
  for (const key of seen) {
    for (const h of neighbors(parseHexKey(key))) if (river.includes(hexKey(h))) seen.add(hexKey(h));
  }
  expect(seen.size).toBe(river.length);
  const loaded = deserializeMap(serializeMap(map));
  expect(loaded.ok).toBe(true);
  if (loaded.ok) expect(loaded.map.items.size).toBe(map.items.size);
});
