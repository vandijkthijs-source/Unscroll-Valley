import { existsSync } from 'fs';
import { join } from 'path';

import { hex, neighbor } from '../hex';
import { ITEMS } from '../catalog';
import { WATER, advanceStage, isReady, placeItem, placePath, setTerrain, stageOf } from '../map';
import { destinations, findRoute } from '../routes';
import { deserializeMap, serializeMap } from '../serialize';
import { initialState, reducer } from '../../state/sandbox';
import { field, okMap } from './helpers';

const A = hex(0, 0);
const B = hex(3, 0);
const stages = ITEMS.lindenhuisje.stages!;

/** Twee huizen met de deur (richting 0) naar elkaar toe verbonden door een pad. */
function street(stageA: number) {
  let map = okMap(placeItem(field(4), 'lindenhuisje', A, 0, stageA));
  map = okMap(placeItem(map, 'huis_trapgevel', B, 3));
  for (let h = neighbor(A, 0); h.q < B.q; h = neighbor(h, 0)) map = okMap(placePath(map, h));
  return map;
}

describe('lindenhuisje', () => {
  it('heeft zeven fases, van bouwplek tot uitgebouwd, met een model voor elke fase', () => {
    expect(stages.map((s) => s.name)).toEqual(['Bouwplek', 'Fundering', 'Skelet', 'Dak', 'Af', 'Verbouwing', 'Uitgebouwd']);
    for (const s of stages) expect(existsSync(join(__dirname, '../../../assets/models', `${s.model}.glb`))).toBe(true);
    expect(stages[ITEMS.lindenhuisje.ready!].name).toBe('Af');
  });

  it('begint geplaatst als bouwplek en gaat fase voor fase verder, binnen de grenzen', () => {
    let map = okMap(placeItem(field(2), 'lindenhuisje', A, 0, 0));
    const id = [...map.items.keys()][0];
    expect(stageOf(map.items.get(id)!)).toBe(0);
    for (let i = 1; i < stages.length; i++) {
      map = okMap(advanceStage(map, id, 1));
      expect(stageOf(map.items.get(id)!)).toBe(i);
    }
    const end = advanceStage(map, id, 1);
    expect(end.ok && end.changed).toBe(false);
    map = okMap(advanceStage(map, id, -99));
    expect(stageOf(map.items.get(id)!)).toBe(0);
  });

  it('items zonder fases hebben geen fase en zijn altijd af', () => {
    const map = okMap(placeItem(field(2), 'huis_trapgevel', A));
    const item = [...map.items.values()][0];
    expect(item.stage).toBeUndefined();
    expect(isReady(item)).toBe(true);
    expect(advanceStage(map, item.id, 1).ok).toBe(false);
  });

  it('een bouwplek is nog geen bestemming; vanaf "Af" lopen bewoners erheen', () => {
    for (let s = 0; s < stages.length; s++) {
      const map = street(s);
      const ready = s >= ITEMS.lindenhuisje.ready!;
      expect(destinations(map).length).toBe(ready ? 2 : 1);
      expect(findRoute(map, B, A) !== null).toBe(ready);
    }
  });

  it('de fase blijft bewaard na opslaan en laden; oude bestanden laden het huis af', () => {
    const map = street(2);
    const back = deserializeMap(serializeMap(map));
    expect(back.ok && stageOf(back.map.items.get('i1')!)).toBe(2);

    const old = JSON.parse(serializeMap(map));
    old.items[0] = old.items[0].slice(0, 4);
    const loaded = deserializeMap(JSON.stringify(old));
    expect(loaded.ok && stageOf(loaded.map.items.get('i1')!)).toBe(ITEMS.lindenhuisje.ready);
  });

  it('fase verder zetten via de selectie is één stap ongedaan te maken', () => {
    let s = initialState(field(2));
    s = reducer(s, { type: 'tool', tool: { kind: 'item', type: 'lindenhuisje' } });
    s = reducer(s, { type: 'apply', at: A });
    expect(s.selected).toBe('i1');
    s = reducer(s, { type: 'stageSelected', steps: 1 });
    expect(stageOf(s.map.items.get('i1')!)).toBe(1);
    s = reducer(s, { type: 'undo' });
    expect(stageOf(s.map.items.get('i1')!)).toBe(0);
  });
});

describe('brug met bouwfases', () => {
  // water onder de brug, paden aan beide landhoofden (richting 0 en 3)
  const E = neighbor(hex(0, 0), 0);
  const W = neighbor(hex(0, 0), 3);
  function river(stage?: number) {
    let map = okMap(setTerrain(field(3), hex(0, 0), WATER));
    map = okMap(placeItem(map, 'brug', hex(0, 0), 0, stage));
    return okMap(placePath(okMap(placePath(map, E)), W));
  }

  it('zonder opgegeven fase (startkaart, oude opslag) ligt de brug er af en kun je erover', () => {
    const map = river();
    expect(stageOf([...map.items.values()][0])).toBe(ITEMS.brug.ready);
    expect(findRoute(map, W, E)).not.toBeNull();
  });

  it('een brug in aanbouw is nog geen oversteek', () => {
    for (let s = 0; s < ITEMS.brug.ready!; s++) {
      expect(findRoute(river(s), W, E)).toBeNull();
    }
  });

  it('in de bouwsandbox begint een nieuwe brug bij "Uitzetten"', () => {
    let s = initialState(okMap(setTerrain(field(3), hex(0, 0), WATER)));
    s = reducer(s, { type: 'tool', tool: { kind: 'item', type: 'brug' } });
    s = reducer(s, { type: 'apply', at: hex(0, 0) });
    expect(s.message?.text ?? null).toBeNull();
    expect(stageOf(s.map.items.get(s.selected!)!)).toBe(0);
  });
});
