import { hex } from '../hex';
import { placeItem, validateMap } from '../map';
import { SAVE_FORMAT, deserializeMap, serializeMap, toSaveFile } from '../serialize';
import { grassField, starterVillage } from '../starter';
import { okMap } from './helpers';

const NOW = new Date('2026-12-13T12:00:00Z');

function load(text: string) {
  const res = deserializeMap(text);
  if (!res.ok) throw new Error(res.error);
  return res;
}

describe('opslaan en herstellen', () => {
  it('het startdorp is geldig', () => {
    expect(validateMap(starterVillage())).toEqual([]);
  });

  it('opslaan -> herstellen -> opslaan geeft exact hetzelfde bestand', () => {
    const map = starterVillage();
    const text = serializeMap(map, NOW);
    const restored = load(text);
    expect(restored.warnings).toEqual([]);
    expect(serializeMap(restored.map, NOW)).toBe(text);
    expect(restored.map.cells.size).toBe(map.cells.size);
    expect(restored.map.items.size).toBe(map.items.size);
  });

  it('grasvarianten, paden en draaiingen blijven behouden', () => {
    const map = starterVillage();
    const restored = load(serializeMap(map)).map;
    expect([...restored.cells.entries()].sort()).toEqual([...map.cells.entries()].sort());
    const strip = (m: typeof map) =>
      [...m.items.values()].map((i) => [i.type, i.anchor.q, i.anchor.r, i.rotation]).sort();
    expect(strip(restored)).toEqual(strip(map));
  });

  it('ids lopen na herstel netjes verder', () => {
    let map = load(serializeMap(grassField(2))).map;
    const res = placeItem(map, 'linde', hex(0, 0));
    map = okMap(res);
    expect(res.id).toBe('i1');
    const again = load(serializeMap(map)).map;
    expect(again.nextId).toBe(2);
  });

  it('weigert kapotte of vreemde bestanden', () => {
    expect(deserializeMap('{niet json').ok).toBe(false);
    expect(deserializeMap('null').ok).toBe(false);
    expect(deserializeMap(JSON.stringify({ format: 'iets anders' })).ok).toBe(false);
    expect(
      deserializeMap(JSON.stringify({ format: SAVE_FORMAT, version: 99, cells: [], items: [] })).ok,
    ).toBe(false);
    expect(deserializeMap(JSON.stringify({ format: SAVE_FORMAT, version: 1 })).ok).toBe(false);
  });

  it('slaat ongeldige onderdelen over en meldt ze', () => {
    const file = toSaveFile(grassField(1), NOW);
    file.cells.push([0, 0, 'w', 0, 0]); // dubbel
    file.cells.push(['x', 1, 'g', 0, 0] as never); // onleesbaar
    file.items.push(['kasteel', 0, 0, 0]); // onbekend type
    file.items.push(['bakkerij', 0, 0, 0]);
    file.items.push(['molen', 0, 0, 0]); // overlapt met de bakkerij
    file.items.push(['brug', 1, 0, 0]); // niet op water
    file.items.push(['linde', 9, 9, 0]); // geen grond
    const res = load(JSON.stringify(file));
    expect(res.map.items.size).toBe(1);
    expect(res.warnings).toHaveLength(6);
    expect(validateMap(res.map)).toEqual([]);
  });

  it('een pad op water uit een bestand wordt geweigerd', () => {
    const file = toSaveFile(grassField(0), NOW);
    file.cells = [[0, 0, 'w', 0, 1]];
    const res = load(JSON.stringify(file));
    expect(res.map.cells.get('0,0')?.path).toBe(false);
    expect(res.warnings.length).toBe(1);
  });
});
