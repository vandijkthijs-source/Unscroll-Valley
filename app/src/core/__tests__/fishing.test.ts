import { approachCrate, stockedFish, tackle, unloadTarget, UNLOAD_SECONDS } from '../../render/fishing';
import * as THREE from 'three';
import { assignRoutes, campSeats, goBack, Participant, stepTrip } from '../../render/orders';
import { fishingPlan, storeFood } from '../fishing';
import { DIRS, hex, hexToPoint, neighbor, neighbors } from '../hex';
import { isWater, itemAt, placeItem, placePath, setTerrain, WATER } from '../map';
import { deserializeMap, serializeMap } from '../serialize';
import { forestCamp } from '../starter';
import { initialState, reducer } from '../../state/sandbox';
import { field, okMap } from './helpers';

const fire = hex(0, 0), stall = hex(1, 0);

it('vindt in het oorspronkelijke boskamp een oever en een losplek', () => {
  const map = okMap(placeItem(forestCamp(), 'voedsel', stall));
  const plan = fishingPlan(map, [fire, fire], itemAt(map, stall)!.id)!;
  expect(plan).toBeTruthy();
  expect(isWater(map, plan.water)).toBe(true);
  for (const path of plan.routes) {
    expect(path[0]).toEqual(fire);
    expect(path[path.length - 1]).toEqual(plan.delivery[0]);
    expect(neighbors(plan.water)).toContainEqual(plan.delivery[0]);
  }
  expect(neighbors(stall)).toContainEqual(plan.delivery[plan.delivery.length - 1]);
});

it('weigert droog land en onbereikbare opslag', () => {
  let map = okMap(placeItem(field(), 'voedsel', stall));
  expect(fishingPlan(map, [fire, fire], 'i1')).toBeNull();
  for (const h of neighbors(stall)) map = okMap(setTerrain(map, h, WATER));
  expect(fishingPlan(map, [hex(-2, 0), hex(-2, 1)], 'i1')).toBeNull();
});

it('bewaart de voorraad per kraam, ook na laden en na een bouwactie terugdraaien', () => {
  let map = okMap(placeItem(field(), 'voedsel', stall));
  map = storeFood(map, 'i1', { vis: 2, graan: 4, brood: 3 });
  const start = reducer(initialState(map), { type: 'tool', tool: { kind: 'item', type: 'voedsel' } });
  const built = reducer(start, { type: 'apply', at: fire });
  const caught = reducer(built, { type: 'catchFish', id: 'i1' });
  expect(itemAt(caught.map, fire)?.food).toBeUndefined();
  const undone = reducer(caught, { type: 'undo' });
  const loaded = deserializeMap(serializeMap(undone.map));
  expect(loaded.ok && itemAt(loaded.map, stall)?.food).toEqual({ vis: 4, graan: 4, brood: 3 });
});

it('loopt in drie etappes van vuur naar water, kraam en eigen zitplek', () => {
  const map = okMap(placeItem(forestCamp(), 'voedsel', stall));
  const plan = fishingPlan(map, [fire, fire], itemAt(map, stall)!.id)!;
  const seats = campSeats(fire, 0);
  function camper(i: number): Participant {
    const group = new THREE.Group();
    group.position.copy(seats[i].feet);
    group.rotation.y = seats[i].yaw;
    return { group, seated: seats[i].height };
  }
  const pair: [Participant, Participant] = [camper(0), camper(1)];
  function arrive() {
    for (let frame = 0; frame < 1800 && !pair.every(p => p.trip?.settled); frame++) {
      pair.forEach(p => stepTrip(p, 1 / 30, .42));
    }
    expect(pair.every(p => p.trip?.settled)).toBe(true);
  }
  assignRoutes(map, pair, plan.routes, plan.water);
  arrive();
  assignRoutes(map, pair, [plan.delivery, plan.delivery], plan.stall);
  approachCrate(pair, map.items.get(plan.id)!);
  arrive();
  pair.forEach(goBack);
  arrive();
  pair.forEach((p, i) => expect(p.group.position.distanceTo(seats[i].feet)).toBeLessThan(.01));
});

it('geeft bij gelijke afstand de voorkeur aan een aangelegd pad', () => {
  let map = okMap(placeItem(field(), 'voedsel', fire));
  map = okMap(setTerrain(map, hex(2, 0), WATER));
  const path = hex(0, 1);
  map = okMap(placePath(map, path));
  const plan = fishingPlan(map, [stall, stall], 'i1')!;
  expect(plan.delivery[plan.delivery.length - 1]).toEqual(path);
});

it.each(DIRS)('legt de vis in de gedraaide kist, stand %i', rotation => {
  const map = okMap(placeItem(field(), 'voedsel', stall, rotation));
  const item = itemAt(map, stall)!;
  const { u, v } = hexToPoint(stall);
  const crate = stockedFish(2);
  crate.position.set(u, 0, -v);
  crate.rotation.y += rotation * Math.PI / 3;
  for (const d of DIRS) {
    const drop = neighbor(stall, d);
    const pair: [Participant, Participant] = [{ group: new THREE.Group(), seated: 0 }, { group: new THREE.Group(), seated: 0 }];
    assignRoutes(map, pair, [[drop], [drop]], stall);
    approachCrate(pair, item);
    pair.forEach((p, i) => {
      const goal = p.trip!.goal;
      p.group.position.copy(goal.feet);
      p.group.rotation.y = goal.yaw;
      const model = new THREE.Group();
      for (const name of ['HandR', 'BovenarmR', 'OnderarmR', 'Borst', 'Hoofd']) {
        const joint = new THREE.Bone();
        joint.name = name;
        model.add(joint);
      }
      const gear = tackle(model, i === 1);
      p.group.add(model, gear.rig);
      const target = unloadTarget(item, i);
      expect(target.position.distanceTo(goal.feet)).toBeLessThan(.5);
      gear.pose(0, true, { ...target, seconds: UNLOAD_SECONDS });
      const fish = gear.rig.children[1];
      const position = fish.getWorldPosition(new THREE.Vector3());
      expect(position.distanceTo(crate.children[i].getWorldPosition(new THREE.Vector3()))).toBeLessThan(.0001);
      const orientation = fish.getWorldQuaternion(new THREE.Quaternion());
      expect(orientation.angleTo(crate.children[i].getWorldQuaternion(new THREE.Quaternion()))).toBeLessThan(.0001);
    });
  }
});
