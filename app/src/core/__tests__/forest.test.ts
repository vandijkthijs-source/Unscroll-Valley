import { TREES, clearOldStumps, forestWork, mistBorder } from '../forest';
import { hex, hexKey, neighbor } from '../hex';
import { WATER, cellAt, itemAt, placeItem, placePath, setTerrain, validateMap } from '../map';
import { START_PROGRESS, deserializeProgress, serializeProgress, settle, startRound, stopRound } from '../rest';
import { deserializeMap, serializeMap } from '../serialize';
import { forestCamp } from '../starter';
import { field, okMap, withPiles } from './helpers';

const fire = hex(0, 0);
const tree = neighbor(fire, 0);
const camp = () => okMap(placeItem(field(3), 'kampvuur', fire));
it.each(TREES)('kapt de bestaande %s en bewaart de stronk tot de volgende ronde', type => {
  const map = okMap(placeItem(camp(), type, tree, 3));
  const result = forestWork(map, 10);
  expect(itemAt(map, tree)?.type).toBe(type);
  expect(result.cuts).toEqual([{ type, anchor: tree, rotation: 3 }]);
  expect(itemAt(result.map, tree)).toBeUndefined();
  const saved = deserializeMap(serializeMap(result.map));
  if (!saved.ok) throw Error(saved.error);
  expect(cellAt(saved.map, tree)?.stump).toEqual({ type, rotation: 3 });
  expect(cellAt(clearOldStumps(saved.map), tree)?.stump).toBeUndefined();
  expect(cellAt(okMap(placePath(saved.map, tree)), tree)?.stump).toBeUndefined();
  expect(cellAt(okMap(placeItem(saved.map, 'lindenhuisje', tree)), tree)?.stump).toBeUndefined();
});
it('kapt niets vanzelf: zonder schaduwen blijft het bos staan en sparen ze energie', () => {
  const map = forestCamp();
  const one = settle(startRound(START_PROGRESS, 0, 5, 1), map, 5000);
  expect(one.progress.result?.cuts).toEqual([]);
  const p = deserializeProgress(serializeProgress(one.progress));
  const two = settle(startRound(p, 0, 15, 1), one.map, 15000);
  expect(two.progress.result?.cuts).toEqual([]);
  expect(two.map.items.size).toBe(map.items.size);
  expect(two.progress.wood).toBe(0);
  expect(two.progress.energy).toBe(20);
  expect(validateMap(two.map)).toEqual([]);
  expect(settle(two.progress, two.map, 20000).map).toBe(two.map);
  const stopped = stopRound(startRound(p, 0, 15), map, 1000);
  expect(stopped.map).toBe(map);
  expect(settle(stopped.progress, map, 1e9).map).toBe(map);
});
it('kiest dichtbij en steekt geen water over zonder brug', () => {
  let map = camp();
  for (let r = -3; r <= 2; r++) map = okMap(setTerrain(map, hex(1, r), WATER));
  map = okMap(placeItem(map, 'linde', hex(2, 0)));
  map = okMap(placeItem(map, 'jonge_eik', hex(-3, 0)));
  map = okMap(placeItem(map, 'els', hex(-1, 0)));
  expect(forestWork(map, 20).cuts.map(c => c.type)).toEqual(['els', 'jonge_eik']);
});
it('verkent na 15 minuten twee tegels achter de nevel zonder de kaart te overschrijven', () => {
  const map = camp();
  const border = mistBorder(map);
  expect(border.every(h => !map.cells.has(hexKey(h)))).toBe(true);
  expect(forestWork(map, 10).found).toHaveLength(0);
  const next = forestWork(map, 15);
  expect(next.found).toHaveLength(2);
  expect(next.map.cells.size).toBe(map.cells.size + 2);
  expect(validateMap(next.map)).toEqual([]);
  expect(mistBorder(next.map)).not.toContainEqual(next.found[0]);
});

it('laat het bos met rust zolang er schaduwen in de rij staan', () => {
  const map = okMap(placeItem(withPiles(camp(), [hex(3, -3)]), 'els', tree));
  const house = { id: 'b1', kind: 'bouwen' as const, type: 'lindenhuisje' as const, q: -2, r: 0, rotation: 0, done: 0 };
  const result = settle(startRound({ ...START_PROGRESS, wood: 20, blueprints: [house] }, 0, 25, 1), map, 25000);
  // het huisje komt af; de els blijft staan
  expect(itemAt(result.map, tree)?.type).toBe('els');
  expect(result.progress.result?.cuts).toEqual([]);
  expect(result.progress.blueprints).toEqual([]);
  expect(result.progress.wood).toBe(5);
});
