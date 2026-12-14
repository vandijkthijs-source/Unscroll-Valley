import * as T from 'three';
import { hex, neighbor, rotateDir } from '../../core/hex';
import { placeItem } from '../../core/map';
import { field, okMap } from '../../core/__tests__/helpers';
import { storeFood } from '../../core/fishing';
import { initialState, reducer } from '../../state/sandbox';
import { doorOpen } from '../doors';
import { Participant, stepTrip } from '../orders';
import { BreadOrder, grainOnDisplay, startBatch, stepBatch, stockedBread } from '../baking';

function setup(rotation: number, graan = 2) {
  const mill = placeItem(field(7), 'molen', hex(0,0), rotation);
  const stall = placeItem(okMap(mill), 'voedsel', hex(3,1), rotation);
  const map = storeFood(okMap(stall), stall.id!, { graan, vis: 3, brood: 1 });
  const pair: [Participant, Participant] = [{ group: new T.Group(), seated: 0 }, { group: new T.Group(), seated: 0 }];
  pair.forEach((p,i) => p.group.position.set(1.73+i*.1, .006, -2));
  return { map, pair, id: mill.id!, shop: stall.id! };
}

it.each([0,1,2,3,4,5])('maalt achter een gesloten deur en bakt bij de oven, stand %i', r => {
  const { map, pair, id, shop } = setup(r);
  const batch = startBatch(map, pair, id)!;
  const phases = new Set<string>();
  const start = pair.map(p => p.group.position.clone());
  let state = initialState(map);
  const order: BreadOrder = { id, order: 'Bakken', deliver: stall => {
    state = reducer(state, { type: 'deliverBread', id, stall });
  }};
  let max = 0;
  for (let frame=0; frame<4000; frame++) {
    if (pair.every(p => p.trip?.settled)) {
      if (pair[0].trip!.returning) break;
      stepBatch(map, pair, batch, order, 1/30);
      phases.add(batch.phase);
      if (batch.phase === 'malen' && batch.time === 0) {
        expect(doorOpen(batch.plan.mill)).toBe(false);
        expect(grainOnDisplay(batch.plan.stall)).toBe(0);
        expect(pair.every(p => 'away' in p && p.away)).toBe(true);
      }
    }
    for (const p of pair) {
      const prev = p.group.position.clone();
      stepTrip(p, 1/30, .42);
      max = Math.max(max, prev.distanceTo(p.group.position));
    }
  }
  expect([...phases]).toContain('malen');
  expect([...phases]).toContain('bakken');
  expect(max).toBeLessThan(.0141);
  pair.forEach((p,i) => expect(p.group.position.distanceTo(start[i])).toBeLessThan(.01));
  expect(doorOpen(batch.plan.mill)).toBe(false);
  expect(state.map.items.get(shop)?.food).toEqual({ vis:3, graan:0, brood:3 });
  expect(stockedBread(3).children).toHaveLength(3);
  expect(reducer(state, { type:'deliverBread', id, stall: shop })).toBe(state);
});

it('begint niet met te weinig graan of een geblokkeerde deur', () => {
  const { map, pair, id, shop } = setup(2, 1);
  expect(startBatch(map, pair, id)).toBeNull();
  const full = storeFood(map, shop, { graan: 4, vis: 0, brood: 0 });
  const blocked = okMap(placeItem(full, 'zwerfkeien', neighbor(hex(0,0), rotateDir(0,2))));
  expect(startBatch(blocked, pair, id)).toBeNull();
});
