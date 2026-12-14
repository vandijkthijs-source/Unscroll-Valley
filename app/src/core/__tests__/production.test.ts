import { grainPlan } from '../grain';
import { passMinutes, START_NEEDS } from '../needs';
import { hex } from '../hex';
import { itemAt, placeItem, setTerrain, WATER } from '../map';
import { storeFood } from '../fishing';
import { productionJobs } from '../production';
import { field, okMap } from './helpers';
import { initialState, reducer } from '../../state/sandbox';

const mill = okMap(placeItem(field(6), 'molen', hex(-3, 0)));
const farm = okMap(placeItem(mill, 'graanakker', hex(0, 0), 0, 3));
const shop = okMap(placeItem(farm, 'voedsel', hex(2, 0)));
const stall = itemAt(shop, hex(2, 0))!.id;
const bank = okMap(setTerrain(shop, hex(4, 0), WATER));
const river = okMap(placeItem(okMap(placeItem(bank, 'kampvuur', hex(0, 2))), 'vistent', hex(3, 0)));

it('plant alleen werk voor aanwezige gebouwen en voorraad', () => {
  expect(productionJobs(farm, false)).toEqual([]);
  expect(productionJobs(shop, false).map(j => j.order)).toEqual(['Graan']);
  expect(productionJobs(river, true).map(j => j.order)).toEqual(['Vissen']);
  const full = storeFood(river, stall, { vis: 12, brood: 6, graan: 6 });
  expect(productionJobs(full, false)).toEqual([]);
});

it('oogst en bakt zonder handmatige opdracht of melding', () => {
  const fieldId = productionJobs(shop, false)[0].id;
  const harvested = reducer(initialState(shop), { type: 'deliverGrain', id: fieldId, stall, quiet: true });
  const bake = productionJobs(harvested.map, false)[0];
  expect(bake.order).toBe('Bakken');
  const baked = reducer(harvested, { type: 'deliverBread', id: bake.id, stall, quiet: true });
  expect(baked.message).toBeNull();
  expect(baked.map.items.get(stall)?.food).toMatchObject({ graan: 0, brood: 2 });
});

it('stopt bij volle kisten, ook tijdens focus, en laat de oogst staan', () => {
  const full = storeFood(river, stall, { vis: 12, brood: 6, graan: 6 });
  expect(productionJobs(full, true)).toEqual([]);
  const state = initialState(full);
  expect(reducer(state, { type: 'catchFish', id: stall })).toBe(state);
  expect(reducer(state, { type: 'deliverGrain', id: itemAt(full, hex(0, 0))!.id, stall })).toBe(state);
  expect(reducer(state, { type: 'deliverBread', id: itemAt(full, hex(-3, 0))!.id, stall })).toBe(state);
  expect(itemAt(state.map, hex(0, 0))!.stage).toBe(3);
  const open = storeFood(full, stall, { vis: 11, brood: 5, graan: 5 });
  expect(productionJobs(open, false)).toEqual([{ order: 'Vissen', id: stall }]);
  const saved = reducer(initialState(open), { type: 'catchFish', id: stall });
  expect(saved.map.items.get(stall)?.food?.vis).toBe(12);
});

it('kiest de volgende vrije kraam wanneer de eerste vol is', () => {
  const full = storeFood(river, stall, { vis: 12, brood: 6, graan: 6 });
  const extra = okMap(placeItem(full, 'voedsel', hex(-1, 2)));
  const second = itemAt(extra, hex(-1, 2))!.id;
  expect(productionJobs(extra, true)).toEqual([{ order: 'Vissen', id: second }]);
  expect(grainPlan(extra, [hex(0, 2), hex(0, 2)], itemAt(extra, hex(0, 0))!.id)?.delivery?.id).toBe(second);
  const result = passMinutes(START_NEEDS, extra, 20);
  expect(result.changes).toEqual([{ id: second, vis: 1, brood: 0 }]);
});
