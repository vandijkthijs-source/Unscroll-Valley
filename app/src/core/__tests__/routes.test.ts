import { connects } from '../autotile';
import { Hex, dirBetween, hex, hexKey } from '../hex';
import { WATER, def, itemAt, placeItem, placePath, removeItem, removeTop, setTerrain } from '../map';
import { destinations, findRoute, reachableDestinations } from '../routes';
import { starterVillage } from '../starter';
import { field, okMap } from './helpers';

const HUIS = hex(-3, -1);
const BAKKERIJ = hex(1, -2);
const MOLEN = hex(-2, 2);

function expectWalkable(map: ReturnType<typeof field>, route: Hex[]) {
  for (let i = 0; i + 1 < route.length; i++) {
    const d = dirBetween(route[i], route[i + 1]);
    expect(d).not.toBeNull();
    expect(connects(map, route[i], d!)).toBe(true);
  }
  // niet door gebouwen heen: alleen begin en eind mogen een gebouw zijn
  for (const h of route.slice(1, -1)) {
    const item = itemAt(map, h);
    if (item) expect(def(item).walk).toBe('over');
  }
}

describe('wandelroutes', () => {
  const village = starterVillage();

  it('van het huis over de brug naar de bakkerij', () => {
    const route = findRoute(village, HUIS, BAKKERIJ);
    expect(route).not.toBeNull();
    expect(route![0]).toEqual(HUIS);
    expect(route![route!.length - 1]).toEqual(BAKKERIJ);
    expect(route!.some((h) => hexKey(h) === '0,0')).toBe(true); // de brug
    expectWalkable(village, route!);
    expect(route).toHaveLength(9);
  });

  it('routes zijn even lang in beide richtingen', () => {
    const all = destinations(village);
    for (const a of all) {
      for (const b of all) {
        const ab = findRoute(village, a, b);
        const ba = findRoute(village, b, a);
        expect(ab?.length).toBe(ba?.length);
      }
    }
  });

  it('alle drie de gebouwen zijn vanaf het huis bereikbaar', () => {
    const reach = reachableDestinations(village, HUIS).map(hexKey).sort();
    expect(reach).toEqual([hexKey(BAKKERIJ), hexKey(MOLEN)].sort());
  });

  it('zonder brug kom je niet over de rivier', () => {
    const bridge = itemAt(village, hex(0, 0))!;
    const map = okMap(removeItem(village, bridge.id));
    expect(findRoute(map, HUIS, BAKKERIJ)).toBeNull();
    expect(findRoute(map, HUIS, MOLEN)).not.toBeNull();
  });

  it('een onderbroken pad breekt de route', () => {
    const map = okMap(removeTop(village, hex(2, -1)));
    expect(findRoute(map, HUIS, BAKKERIJ)).toBeNull();
  });

  it('een gebouw met de deur van het pad af is onbereikbaar', () => {
    const molen = itemAt(village, MOLEN)!;
    let map = okMap(removeItem(village, molen.id));
    map = okMap(placeItem(map, 'molen', MOLEN, 1));
    expect(findRoute(map, HUIS, MOLEN)).toBeNull();
  });

  it('je loopt nooit door een gebouw heen', () => {
    // pad - huis - pad op een rij, met de deur naar links: rechts is onbereikbaar
    let map = field(3);
    for (const h of [hex(-2, 0), hex(-1, 0), hex(1, 0), hex(2, 0)]) map = okMap(placePath(map, h));
    map = okMap(placeItem(map, 'huis_trapgevel', hex(0, 0), 3));
    expect(findRoute(map, hex(-2, 0), hex(2, 0))).toBeNull();
    expect(findRoute(map, hex(-2, 0), hex(0, 0))).toEqual([hex(-2, 0), hex(-1, 0), hex(0, 0)]);
  });

  it('kiest de kortste van twee routes', () => {
    // een ring van pad: kort en lang om
    let map = field(3);
    const ring = [hex(1, 0), hex(1, -1), hex(0, -1), hex(-1, 0), hex(-1, 1), hex(0, 1)];
    for (const h of ring) map = okMap(placePath(map, h));
    const route = findRoute(map, hex(1, 0), hex(0, -1));
    expect(route).toEqual([hex(1, 0), hex(1, -1), hex(0, -1)]);
    expectWalkable(map, route!);
  });

  it('de brug is alleen in de lengte over te steken', () => {
    let map = field(3);
    map = okMap(setTerrain(map, hex(0, 0), WATER));
    map = okMap(placeItem(map, 'brug', hex(0, 0), 0));
    // dwars: paden aan de zijkanten (richting 1 en 4) raken de brug niet
    let across = okMap(placePath(map, hex(0, 1)));
    across = okMap(placePath(across, hex(0, -1)));
    expect(findRoute(across, hex(0, 1), hex(0, -1))).toBeNull();
    // in de lengte: landhoofden in richting 0 en 3
    let along = okMap(placePath(map, hex(1, 0)));
    along = okMap(placePath(along, hex(-1, 0)));
    expect(findRoute(along, hex(1, 0), hex(-1, 0))).toEqual([hex(1, 0), hex(0, 0), hex(-1, 0)]);
  });

  it('het pad sluit aan op de hekopening van de graanakker, maar niemand loopt de akker in', () => {
    const akker = itemAt(village, hex(-1, 3))!;
    expect(akker.type).toBe('graanakker');
    expect(connects(village, hex(-1, 2), 1)).toBe(true); // pad -> hek
    expect(findRoute(village, HUIS, hex(-1, 3))).toBeNull();
    for (const b of destinations(village)) {
      for (const h of findRoute(village, HUIS, b) ?? []) expect(itemAt(village, h)?.type).not.toBe('graanakker');
    }
  });

  it('een route naar jezelf is één stap', () => {
    expect(findRoute(village, HUIS, HUIS)).toEqual([HUIS]);
  });
});
