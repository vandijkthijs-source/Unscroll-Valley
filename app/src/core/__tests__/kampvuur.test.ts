import { connects } from '../autotile';
import { DIRS, Dir, hex, neighbor, opposite } from '../hex';
import { ITEMS } from '../catalog';
import { advanceStage, isReady, itemAt, placeItem, placePath, removeItem, stageOf } from '../map';
import { findRoute, reachableDestinations } from '../routes';
import { field, okMap } from './helpers';

const C = hex(0, 0);
const OPEN = [0, 2, 3, 5];

describe('kampvuur', () => {
  it('is een bestemming op gras met vier padkanten; de zitstammen staan in richting 1 en 4', () => {
    const d = ITEMS.kampvuur;
    expect(d.walk).toBe('bestemming');
    expect(d.yard).toBe(false);
    expect([...d.connectors].sort()).toEqual(OPEN);
  });

  describe.each([0, 1, 2, 3, 4, 5])('stand %i', (rot) => {
    it.each(DIRS)('pad in richting %i sluit alleen aan aan een open kant', (d) => {
      let map = okMap(placeItem(field(2), 'kampvuur', C, rot));
      map = okMap(placePath(map, neighbor(C, d)));
      const open = OPEN.includes((d - rot + 6) % 6);
      expect(connects(map, C, d)).toBe(open);
      expect(connects(map, neighbor(C, d), opposite(d))).toBe(open);
    });
  });

  it('bewoners lopen over het pad naar het kampvuur en weer naar huis', () => {
    // huis op (-2,0) met de deur naar (−1,0); pad (−1,0) ligt aan de open kant 3 van het kampvuur
    let map = okMap(placeItem(field(3), 'huis_trapgevel', hex(-2, 0), 0));
    map = okMap(placeItem(map, 'kampvuur', C, 0));
    map = okMap(placePath(map, hex(-1, 0)));
    expect(findRoute(map, hex(-2, 0), C)).toEqual([hex(-2, 0), hex(-1, 0), C]);
    expect(findRoute(map, C, hex(-2, 0))).toEqual([C, hex(-1, 0), hex(-2, 0)]);
    expect(reachableDestinations(map, hex(-2, 0)).map((h) => `${h.q},${h.r}`)).toContain('0,0');
  });

  it('niemand loopt dwars door het kampvuur naar de overkant', () => {
    let map = field(3);
    for (const h of [hex(-1, 0), hex(1, 0)]) map = okMap(placePath(map, h));
    map = okMap(placeItem(map, 'huis_trapgevel', hex(-2, 0), 0));
    map = okMap(placeItem(map, 'bakkerij', hex(2, 0), 3));
    map = okMap(placeItem(map, 'kampvuur', C, 0));
    expect(findRoute(map, hex(-2, 0), hex(2, 0))).toBeNull();
    expect(findRoute(map, hex(-2, 0), C)).not.toBeNull();
  });

  it('weghalen laat de paden er gewoon liggen', () => {
    let map = okMap(placeItem(field(2), 'kampvuur', C, 0));
    map = okMap(placePath(map, neighbor(C, 0 as Dir)));
    const id = itemAt(map, C)!.id;
    map = okMap(removeItem(map, id));
    expect(itemAt(map, C)).toBeUndefined();
    expect(map.cells.get('1,0')?.path).toBe(true);
  });
});

describe('kampvuur: brandstanden', () => {
  it('fel, laag en smeulend; elke stand blijft een bestemming en heeft een model', () => {
    const d = ITEMS.kampvuur;
    expect(d.stages!.map((s) => s.name)).toEqual(['Fel', 'Laag', 'Smeulend']);
    expect(d.work).toBeUndefined();
    let map = okMap(placeItem(field(2), 'kampvuur', C, 0, 0));
    const id = [...map.items.keys()][0];
    for (let s = 0; s < 3; s++) {
      expect(stageOf(map.items.get(id)!)).toBe(s);
      expect(isReady(map.items.get(id)!)).toBe(true);
      map = okMap(advanceStage(map, id, 1));
    }
  });

  it('zonder opgegeven stand (startkaart) brandt het vuur fel', () => {
    const map = okMap(placeItem(field(2), 'kampvuur', C));
    expect(stageOf([...map.items.values()][0])).toBe(0);
  });
});

describe('houtstapel', () => {
  it('klein, middel en groot; geen bestemming en geen doorgang', () => {
    const d = ITEMS.houtstapel;
    expect(d.stages!.map((s) => s.name)).toEqual(['Klein', 'Middel', 'Groot']);
    let map = okMap(placeItem(field(2), 'houtstapel', C, 0, 0));
    const id = [...map.items.keys()][0];
    map = okMap(advanceStage(map, id, 2));
    expect(stageOf(map.items.get(id)!)).toBe(2);
    expect(reachableDestinations(map, C)).toEqual([]);
  });
});

describe('houtstapel: paden', () => {
  it.each(DIRS)('een pad in richting %i sluit aan op het erf', (d) => {
    let map = okMap(placeItem(field(2), 'houtstapel', C, 0, 0));
    map = okMap(placePath(map, neighbor(C, d)));
    expect(connects(map, C, d)).toBe(true);
    expect(connects(map, neighbor(C, d), opposite(d))).toBe(true);
  });

  it('bewoners lopen er niet doorheen', () => {
    let map = okMap(placeItem(field(3), 'houtstapel', C, 0, 0));
    map = okMap(placePath(okMap(placePath(map, neighbor(C, 0))), neighbor(C, 3)));
    expect(findRoute(map, neighbor(C, 0), neighbor(C, 3))).toBeNull();
  });
});
