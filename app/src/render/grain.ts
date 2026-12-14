import * as T from 'three';
import { grainPlan, grainStages, harvestEnd } from '../core/grain';
import { hexToPoint } from '../core/hex';
import type { Placed, StadMap } from '../core/map';
import { approachCrate, stallFront } from './fishing';
import { assignRoutes, goBack, Participant, standingOn } from './orders';

export type GrainOrder = {
  order: 'Graan'; id: string;
  grow: (stage: number) => void;
  deliver: (stall: string) => void;
};

type Farmer = Participant & { farming?: Farm };
type Pair = [Farmer, Farmer];
type Farm = {
  plan: NonNullable<ReturnType<typeof grainPlan>>;
  time: number;
  stage: number;
  carrying: boolean;
  unload: number;
  targets?: ReturnType<typeof grainSlot>[];
};

const crops = new WeakMap<Placed, Farm>();
export function cropHeight(field: Placed) {
  const farm = crops.get(field);
  return farm ? 1 - .95 * T.MathUtils.smoothstep(farm.time, 14, 17.6) : 1;
}

export function startFarm(map: StadMap, pair: Pair, id: string): Farm | null {
  const plan = grainPlan(map, [standingOn(pair[0]), standingOn(pair[1])], id);
  if (!plan) return null;
  const stage = plan.field.stage ?? 0;
  assignRoutes(map, pair, plan.routes, plan.field.anchor);
  const { u, v } = hexToPoint(plan.field.anchor);
  // Samen aan de rand van de akker, met de voeten buiten het hek.
  for (const p of pair) {
    const { feet } = p.trip!.goal;
    const edge = feet.clone().lerp(new T.Vector3(u, feet.y, -v), .34);
    p.trip!.points.push(edge);
    p.trip!.goal = { feet: edge, yaw: Math.atan2(u - edge.x, -v - edge.z), height: 0 };
  }
  return { plan, time: grainStages[stage], stage, carrying: false, unload: 0 };
}

export function stopFarm(pair: Pair, field?: Placed) {
  if (field) crops.delete(field);
  for (const p of pair) {
    p.farming = undefined;
    if (p.trip) goBack(p);
  }
}

// Alleen na aankomst tikt de klok. Bij onderbreking blijft de laatst opgeslagen fase staan.
export function stepFarm(map: StadMap, pair: Pair, order: GrainOrder, farm: Farm, dt: number) {
  const field = map.items.get(order.id)!;
  const delivery = farm.plan.delivery;
  if (farm.carrying && delivery) {
    farm.unload += dt;
    if (farm.unload >= 2.25) {
      stopFarm(pair, field);
      order.deliver(delivery.id);
    }
    return;
  }
  farm.time += dt;
  for (const p of pair) p.farming = farm;
  if (farm.stage < 3 && farm.time >= grainStages[farm.stage + 1]) {
    order.grow(++farm.stage);
    return;
  }
  if (field.stage !== 3) return;
  if (!delivery) {
    stopFarm(pair, field);
    return;
  }
  crops.set(field, farm);
  if (farm.time < harvestEnd) return;
  const stall = map.items.get(delivery.id)!;
  farm.carrying = true;
  assignRoutes(map, pair, [delivery.route, delivery.route], stall.anchor);
  const left = approachCrate(pair, stall, 0);
  const { u, v } = hexToPoint(stall.anchor);
  const turn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), stallFront + stall.rotation * Math.PI / 3);
  const start = Math.min(stall.food?.graan ?? 0, 4);
  farm.targets = pair.map((_, i) => {
    const target = grainSlot(start + (i === left ? 0 : 1));
    target.position.applyQuaternion(turn).add(new T.Vector3(u, 0, -v));
    target.rotation.premultiply(turn);
    return target;
  });
}

const straw = new T.MeshStandardMaterial({ color: 0xe59c2b, flatShading: true });
const wheat = new T.MeshStandardMaterial({ color: 0xffdb68, flatShading: true });
const twine = new T.MeshStandardMaterial({ color: 0x944629 });
const stalk = new T.CylinderGeometry(.036, .029, .146, 7);
const ear = new T.IcosahedronGeometry(.012);
const tie = new T.CylinderGeometry(.035, .035, .022, 7);
const kernel = new T.OctahedronGeometry(.009);
const smooth = T.MathUtils.smoothstep;

export function sheaf() {
  const bundle = new T.Group();
  bundle.add(new T.Mesh(stalk, straw), new T.Mesh(tie, twine));
  for (let i = 0; i < 9; i++) {
    const tip = new T.Mesh(ear, wheat);
    tip.scale.y = 2.4;
    tip.position.set(.026 * Math.sin(i * 2.4), .08 + .012 * Math.cos(i), .026 * Math.cos(i * 2.4));
    bundle.add(tip);
  }
  return bundle;
}

// De middelste kist is 0,17 eenheid breed. Twee schoven per laag.
// Hand en voorraad gebruiken exact dezelfde eindpose.
export function grainSlot(index: number) {
  return {
    position: new T.Vector3(index % 2 ? .04 : -.04, .175 + .072 * Math.floor(index / 2), -.019),
    rotation: new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), Math.PI / 2),
  };
}

export function stockedGrain(count: number) {
  const stock = new T.Group();
  stock.rotation.y = stallFront;
  for (let i = 0; i < Math.min(count, 6); i++) {
    const bundle = sheaf();
    const slot = grainSlot(i);
    bundle.position.copy(slot.position);
    bundle.quaternion.copy(slot.rotation);
    stock.add(bundle);
  }
  return stock;
}

export function farmTools(model: T.Object3D, second: boolean) {
  const rig = new T.Group();
  const bundle = sheaf();
  const destination = new T.Vector3(), orientation = new T.Quaternion();
  const seeds = Array.from({ length: 10 }, () => new T.Mesh(kernel, wheat));
  rig.add(bundle, ...seeds);
  rig.visible = false;
  const joint = (name: string) => model.getObjectByName(name)!;
  const chest = joint('Borst'), head = joint('Hoofd'), hand = joint('HandR');
  const arm = joint('BovenarmR'), elbow = joint('OnderarmR'), left = joint('BovenarmL');
  const grip = new T.Vector3();
  function pose(farm: Farm) {
    const t = Math.max(0, farm.time - (second ? .23 : 0));
    const sow = smooth(t, 0, .35) * (1 - smooth(t, 3.3, 3.75));
    const reap = smooth(t, 13.4, 14) * (1 - smooth(t, 16.9, 17.6));
    const sweep = Math.sin(t * Math.PI * 1.65);
    const lift = smooth(t, 16.7, 17.6);
    const time = farm.unload - (second ? .72 : 0);
    const put = smooth(time, .38, 1.08);
    const reach = smooth(time, 0, .54) * (1 - smooth(time, 1, 1.45));
    const hold = lift * (1 - smooth(time, .92, 1.45));
    rig.visible = true;
    chest.rotateX(.18 * sow + (.82 + .2 * sweep) * reap + .36 * reach);
    head.rotateX(.16 * sow - .3 * reap + .06 * Math.sin(t * 2));
    arm.rotateX(-(.86 + .38 * sweep) * sow - .56 * reap - 1.12 * hold - .47 * reach);
    arm.rotateZ(.65 * sweep * (sow + reap));
    elbow.rotateX(-.38 * sow - .21 * reap - .56 * hold);
    left.rotateX(-.58 * sow - .88 * reap - 1.05 * hold);
    rig.worldToLocal(hand.getWorldPosition(grip));
    seeds.forEach((seed, i) => {
      const f = (t * .825 - .22 - i * .027) % 1;
      seed.visible = t < 3.75 && f >= 0 && f < .62;
      if (!seed.visible) return;
      const a = f / .62;
      seed.position.copy(grip);
      seed.position.x += (i - 4.5) * .049 * a;
      seed.position.y += (.04 - grip.y) * a + .15 * Math.sin(a * Math.PI);
      seed.position.z += (.22 + (i % 4) * .085) * a;
    });
    bundle.visible = lift > .01;
    bundle.scale.setScalar(Math.min(1, lift * 3));
    bundle.position.copy(grip);
    bundle.rotation.set(0, 0, .97);
    const target = farm.targets?.[second ? 1 : 0];
    if (target && time > 0) {
      rig.worldToLocal(destination.copy(target.position));
      rig.getWorldQuaternion(orientation).invert().multiply(target.rotation);
      bundle.position.y += .10 * smooth(time, 0, .42);
      bundle.position.lerp(destination, put);
      bundle.position.y += .075 * Math.sin(put * Math.PI);
      bundle.quaternion.slerp(orientation, smooth(time, .14, .92));
    }
  }
  return { rig, pose, hide: () => { rig.visible = false; } };
}
