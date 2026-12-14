import { fieldBoundary } from '../../core/grain';
import * as T from 'three';
import { hex, hexToPoint } from '../../core/hex';
import { placeItem } from '../../core/map';
import { field, okMap } from '../../core/__tests__/helpers';
import { deserializeMap, serializeMap } from '../../core/serialize';
import { initialState, reducer } from '../../state/sandbox';
import { GrainOrder, cropHeight, farmTools, stockedGrain, startFarm, stepFarm } from '../grain';
import { Participant, stepTrip } from '../orders';

it.each([true, false])('zaait, groeit en loopt terug met bereikbare voedselkraam: %s', hasShop => {
  const placed = placeItem(field(5), 'graanakker', hex(0, 2));
  const id = placed.id!;
  const map = okMap(placed);
  const shop = placeItem(map, 'voedsel', hex(3, 0));
  let state = initialState(hasShop ? okMap(shop) : map);
  const pair: [Participant, Participant] = [
    { group: new T.Group(), seated: 0 }, { group: new T.Group(), seated: 0 },
  ];
  pair[1].group.position.x = .18;
  const start = pair.map(p => p.group.position.clone());
  const farm = startFarm(state.map, pair, id)!;
  const stages = [state.map.items.get(id)!.stage];
  let deliveries = 0;
  let height = 1;
  const order: GrainOrder = {
    order: 'Graan', id,
    grow: stage => {
      state = reducer(state, { type: 'growGrain', id, stage });
      stages.push(state.map.items.get(id)!.stage);
      const restored = deserializeMap(serializeMap(state.map));
      expect(restored.ok && restored.map.items.get(id)?.stage).toBe(stage);
    },
    deliver: stall => {
      deliveries++;
      expect(stall).toBe(shop.id);
      state = reducer(state, { type: 'deliverGrain', id, stall });
    },
  };
  let max = 0;
  for (let frame = 0; frame < 2500; frame++) {
    if (pair.every(p => p.trip?.settled)) {
      if (pair[0].trip!.returning) break;
      stepFarm(state.map, pair, order, farm, 1 / 30);
      height = Math.min(height, cropHeight(state.map.items.get(id)!));
    }
    pair.forEach(p => {
      const previous = p.group.position.clone();
      stepTrip(p, 1 / 30, .42);
      max = Math.max(max, p.group.position.distanceTo(previous));
    });
  }
  expect(max).toBeLessThan(.0141);
  expect(stages).toEqual([0, 1, 2, 3]);
  expect(deliveries).toBe(hasShop ? 1 : 0);
  expect(height).toBeCloseTo(hasShop ? .05 : 1);
  expect(state.map.items.get(id)?.stage).toBe(hasShop ? 0 : 3);
  if (hasShop) expect(state.map.items.get(shop.id!)?.food?.graan).toBe(2);
  pair.forEach((p, i) => expect(p.group.position.distanceTo(start[i])).toBeCloseTo(0));
});

it('vier akkers delen één buitenhek zonder tussenhekken', () => {
  let map = field(4);
  for (const h of [hex(0,0), hex(0,1), hex(1,0), hex(1,1)]) {
    map = okMap(placeItem(map, 'graanakker', h));
  }
  const masks = [...map.items.values()].map(item => fieldBoundary(map, item));
  expect(masks.map(m => m & 63)).toEqual([60, 14, 49, 39]);
  expect(masks.filter(m => m >> 6)).toHaveLength(1);
});

it.each([0,1,2,3,4,5])('legt beide schoven op hun voorraadplek bij stand %i', rotation => {
  const fieldResult = placeItem(field(5), 'graanakker', hex(0, 2), 0, 3);
  const shop = placeItem(okMap(fieldResult), 'voedsel', hex(2, 0), rotation);
  const map = okMap(shop);
  const pair: [Participant, Participant] = [
    { group: new T.Group(), seated: 0 }, { group: new T.Group(), seated: 0 },
  ];
  const id = fieldResult.id!;
  const farm = startFarm(map, pair, id)!;
  farm.time = 18;
  stepFarm(map, pair, { order: 'Graan', id, grow: jest.fn(), deliver: jest.fn() }, farm, .01);
  const stall = new T.Group();
  const { u, v } = hexToPoint(map.items.get(shop.id!)!.anchor);
  stall.position.set(u, 0, -v);
  stall.rotation.y = rotation * Math.PI / 3;
  const stock = stockedGrain(2);
  stall.add(stock);
  farm.unload = 2.2;
  const targets = new Set<number>();
  pair.forEach((p, i) => {
    p.group.position.copy(p.trip!.goal.feet);
    p.group.rotation.y = p.trip!.goal.yaw;
    const model = new T.Group();
    for (const name of ['Borst','Hoofd','HandR','BovenarmR','OnderarmR','BovenarmL']) {
      const bone = new T.Bone();
      bone.name = name;
      model.add(bone);
    }
    const tools = farmTools(model, i === 1);
    p.group.add(model, tools.rig);
    tools.pose(farm);
    const bundle = tools.rig.children[0];
    expect(bundle.visible).toBe(true);
    const pos = bundle.getWorldPosition(new T.Vector3());
    const index = stock.children.findIndex(o => o.getWorldPosition(new T.Vector3()).distanceTo(pos) < 1e-6);
    expect(index).toBeGreaterThanOrEqual(0);
    targets.add(index);
    const q = bundle.getWorldQuaternion(new T.Quaternion());
    expect(q.angleTo(stock.children[index].getWorldQuaternion(new T.Quaternion()))).toBeLessThan(1e-6);
  });
  expect(targets.size).toBe(2);
  expect(stockedGrain(20).children).toHaveLength(6);
});
