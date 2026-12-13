import { ITEMS, ITEM_TYPE_IDS } from '../catalog';
import { DIRS, hex, hexKey, hexesInRadius, neighbor } from '../hex';
import {
  WATER,
  checkItemPlacement,
  emptyMap,
  footprintOf,
  grass,
  itemAt,
  placeItem,
  placePath,
  removeItem,
  removeTerrain,
  removeTop,
  rotateItem,
  setTerrain,
  validateMap,
} from '../map';
import { field, okMap, rng } from './helpers';

const C = hex(0, 0);

describe('plaatsingsregels', () => {
  it('niets kan op een lege plek zonder grond', () => {
    const map = emptyMap();
    for (const t of ITEM_TYPE_IDS) expect(placeItem(map, t, C).ok).toBe(false);
    expect(placePath(map, C).ok).toBe(false);
  });

  it('grond kan overal, de kaart is onbegrensd', () => {
    let map = emptyMap();
    for (const h of [hex(0, 0), hex(500, -300), hex(-1000, 1000)]) {
      map = okMap(setTerrain(map, h, grass(h)));
    }
    expect(map.cells.size).toBe(3);
  });

  it('landitems alleen op gras, de brug alleen op water', () => {
    const land = field(2);
    const water = okMap(setTerrain(land, C, WATER));
    for (const t of ITEM_TYPE_IDS) {
      const d = ITEMS[t];
      if (d.surface === 'land') {
        expect(placeItem(water, t, C).ok).toBe(false);
      } else {
        expect(placeItem(land, t, C).ok).toBe(false);
      }
    }
    expect(placeItem(water, 'brug', C, 0).ok).toBe(true);
  });

  it('een brug moet aan beide kanten op land rusten', () => {
    let map = okMap(setTerrain(field(2), C, WATER));
    map = okMap(setTerrain(map, neighbor(C, 0), WATER));
    const res = placeItem(map, 'brug', C, 0);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.reason).toMatch(/beide kanten land/);
    expect(placeItem(map, 'brug', C, 1).ok).toBe(true);
    // aan de rand van de kaart (geen grond) mag ook niet
    const lonely = okMap(setTerrain(emptyMap(), C, WATER));
    expect(placeItem(lonely, 'brug', C, 0).ok).toBe(false);
  });

  it('paden niet op water, en niet onder een item', () => {
    let map = okMap(setTerrain(field(2), C, WATER));
    expect(placePath(map, C).ok).toBe(false);
    map = okMap(placeItem(map, 'zomereik', hex(1, 0)));
    expect(placePath(map, hex(1, 0)).ok).toBe(false);
  });

  it('items niet op een pad; grond onder een pad of item niet tot water maken', () => {
    let map = okMap(placePath(field(2), C));
    expect(placeItem(map, 'bakkerij', C).ok).toBe(false);
    expect(setTerrain(map, C, WATER).ok).toBe(false);
    map = okMap(placeItem(map, 'molen', hex(1, 0)));
    expect(setTerrain(map, hex(1, 0), WATER).ok).toBe(false);
    // gras van variant wisselen mag wel
    expect(setTerrain(map, hex(1, 0), grass(hex(1, 0), 5)).ok).toBe(true);
  });

  it('een landhoofd van een brug blijft vrij en blijft land', () => {
    let map = okMap(setTerrain(field(2), C, WATER));
    map = okMap(placeItem(map, 'brug', C, 0));
    const end = neighbor(C, 0);
    expect(placeItem(map, 'zomereik', end).ok).toBe(false);
    expect(setTerrain(map, end, WATER).ok).toBe(false);
    expect(placePath(map, end).ok).toBe(true);
    // ook een brug neerleggen op een bezet landhoofd mag niet
    let other = okMap(setTerrain(field(2), C, WATER));
    other = okMap(placeItem(other, 'els', neighbor(C, 3)));
    expect(placeItem(other, 'brug', C, 0).ok).toBe(false);
  });

  it('grond weghalen neemt alles mee wat erop staat of erop rust', () => {
    let map = okMap(setTerrain(field(2), C, WATER));
    map = okMap(placeItem(map, 'brug', C, 0));
    map = okMap(removeTerrain(map, neighbor(C, 0)));
    expect(map.items.size).toBe(0);
    expect(validateMap(map)).toEqual([]);
  });

  it('de gum haalt laag voor laag weg: item, pad, grond', () => {
    let map = okMap(placePath(field(1), C));
    map = okMap(placeItem(map, 'veldbloemen', hex(1, 0)));
    const a = removeTop(map, hex(1, 0));
    expect(a.removed).toBe('item');
    const b = removeTop(map, C);
    expect(b.removed).toBe('pad');
    const c = removeTop(okMap(b), C);
    expect(c.removed).toBe('grond');
    expect(removeTop(okMap(c), C).removed).toBeNull();
  });

  it('draaien slaat ongeldige standen over', () => {
    // brug met water aan de kanten 0/3: alleen stand 1 en 2 zijn geldig
    let map = okMap(setTerrain(field(2), C, WATER));
    map = okMap(setTerrain(map, neighbor(C, 0), WATER));
    map = okMap(setTerrain(map, neighbor(C, 3), WATER));
    const placed = placeItem(map, 'brug', C, 1);
    map = okMap(placed);
    const id = placed.id!;
    map = okMap(rotateItem(map, id));
    expect(map.items.get(id)!.rotation).toBe(2);
    map = okMap(rotateItem(map, id));
    expect(map.items.get(id)!.rotation).toBe(4); // 4 = zelfde as als 1
    expect(validateMap(map)).toEqual([]);
  });

  it('draaien kan niet als geen enkele andere stand past', () => {
    let map = field(1);
    const placed = placeItem(map, 'graanakker', hex(1, -1), 0);
    map = okMap(placed);
    // alle hexen rond het anker vol zetten, behalve de huidige voetafdruk
    const own = new Set(footprintOf(map.items.get(placed.id!)!).map(hexKey));
    for (const d of DIRS) {
      const n = neighbor(hex(1, -1), d);
      if (!own.has(hexKey(n)) && map.cells.has(hexKey(n))) map = okMap(placeItem(map, 'zwerfkeien', n));
    }
    const res = rotateItem(map, placed.id!);
    expect(res.ok).toBe(false);
  });

  it('bewerkingen veranderen de oude kaart niet', () => {
    const before = field(2);
    const snapshot = JSON.stringify([...before.cells]);
    okMap(placePath(before, C));
    okMap(placeItem(before, 'molen', hex(1, 0)));
    okMap(removeTerrain(before, hex(0, 1)));
    expect(JSON.stringify([...before.cells])).toBe(snapshot);
    expect(before.items.size).toBe(0);
  });

  it('onbeperkt bouwen: geen budget of focuspunten', () => {
    let map = field(12);
    let placed = 0;
    for (const h of hexesInRadius(C, 12)) {
      const res = placeItem(map, 'veldbloemen', h);
      map = okMap(res);
      placed++;
    }
    expect(placed).toBe(map.cells.size);
    expect(map.items.size).toBe(placed);
  });

  it('een duizend willekeurige bewerkingen laten de kaart altijd geldig', () => {
    const rand = rng(1234);
    let map = field(4);
    const area = hexesInRadius(C, 5);
    const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
    let succeeded = 0;
    for (let i = 0; i < 1000; i++) {
      const h = pick(area);
      const op = Math.floor(rand() * 7);
      let res;
      if (op === 0) res = setTerrain(map, h, rand() < 0.3 ? WATER : grass(h));
      else if (op === 1) res = placePath(map, h);
      else if (op === 2) res = placeItem(map, pick(ITEM_TYPE_IDS), h, Math.floor(rand() * 6));
      else if (op === 3) res = removeTop(map, h);
      else if (op === 4) res = placeItem(map, 'brug', h, Math.floor(rand() * 6));
      else if (op === 5 && map.items.size > 0) res = rotateItem(map, pick([...map.items.keys()]));
      else res = removeTerrain(map, h);
      if (res.ok) {
        map = res.map;
        succeeded++;
      }
      expect(validateMap(map)).toEqual([]);
    }
    expect(succeeded).toBeGreaterThan(300);
  });
});

describe('overlappingen', () => {
  const rotations = [0, 1, 2, 3, 4, 5];

  it('voetafdrukken draaien mee en blijven aaneengesloten', () => {
    for (const r of rotations) {
      const cells = footprintOf({ type: 'graanakker', anchor: C, rotation: r });
      expect(new Set(cells.map(hexKey)).size).toBe(3);
      expect(cells[0]).toEqual(C);
    }
  });

  it('twee graanakkers: plaatsen lukt precies als de voetafdrukken niet overlappen', () => {
    const base = field(5);
    let checked = 0;
    for (const ra of rotations) {
      const first = okMap(placeItem(base, 'graanakker', C, ra));
      const taken = new Set(footprintOf({ type: 'graanakker', anchor: C, rotation: ra }).map(hexKey));
      for (const b of hexesInRadius(C, 3)) {
        for (const rb of rotations) {
          const cells = footprintOf({ type: 'graanakker', anchor: b, rotation: rb });
          const overlaps = cells.some((h) => taken.has(hexKey(h)));
          const res = placeItem(first, 'graanakker', b, rb);
          expect(res.ok).toBe(!overlaps);
          if (!res.ok) expect(res.reason).toMatch(/bezet/);
          checked++;
        }
      }
    }
    expect(checked).toBe(6 * 37 * 6);
  });

  it('elk item tegen elk ander item op dezelfde plek: altijd geweigerd', () => {
    let base = field(2);
    base = okMap(setTerrain(base, C, WATER));
    for (const a of ITEM_TYPE_IDS) {
      const at = ITEMS[a].surface === 'water' ? C : hex(1, 1);
      const rot = a === 'brug' ? 1 : 0;
      const first = placeItem(base, a, at, rot);
      if (!first.ok) continue;
      for (const b of ITEM_TYPE_IDS) {
        for (const r of rotations) {
          const res = placeItem(first.map, b, at, r);
          expect(res.ok).toBe(false);
        }
      }
    }
  });

  it('itemAt vindt het item op elke hex van zijn voetafdruk', () => {
    const map = okMap(placeItem(field(3), 'graanakker', C, 2));
    const item = [...map.items.values()][0];
    for (const h of footprintOf(item)) expect(itemAt(map, h)?.id).toBe(item.id);
    expect(itemAt(okMap(removeItem(map, item.id)), C)).toBeUndefined();
  });

  it('checkItemPlacement negeert het eigen item (voor draaien)', () => {
    const placed = placeItem(field(3), 'graanakker', C, 0);
    const map = okMap(placed);
    expect(checkItemPlacement(map, 'graanakker', C, 0, placed.id)).toBeNull();
    expect(checkItemPlacement(map, 'graanakker', C, 0)).not.toBeNull();
  });
});
