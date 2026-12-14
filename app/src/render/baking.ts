import * as T from 'three';
import { bakingPlan } from '../core/baking';
import { hexToPoint } from '../core/hex';
import { Placed, StadMap } from '../core/map';
import { holdDoor } from './doors';
import { approachCrate, stallFront } from './fishing';
import { grainSlot, sheaf } from './grain';
import { Participant, assignRoutes, goBack, standingOn } from './orders';

export type BreadOrder = { order: 'Bakken'; id: string; deliver: (stall: string) => void };
type Baker = Participant & { batch?: Batch; away?: boolean };
type Pair = [Baker, Baker];
type Phase = 'ophalen' | 'naar molen' | 'eerste binnen' | 'tweede binnen' | 'malen'
  | 'eerste buiten' | 'tweede buiten' | 'bakken' | 'afleveren';
type Batch = {
  plan: NonNullable<ReturnType<typeof bakingPlan>>;
  phase: Phase;
  time: number;
  left: number;
  home: T.Vector3[][];
  targets: T.Vector3[];
};
const up = new T.Vector3(0, 1, 0);
const angle = (item: Placed) => stallFront + item.rotation * Math.PI / 3;
function world(item: Placed, point: T.Vector3) {
  const { u, v } = hexToPoint(item.anchor);
  return point.applyAxisAngle(up, angle(item)).add(new T.Vector3(u, 0, -v));
}

const crust = new T.MeshStandardMaterial({ color: 0xcf7028, flatShading: true });
const cream = new T.MeshStandardMaterial({ color: 0xffdc93, flatShading: true });
const oval = new T.SphereGeometry(1, 12, 8);
export function loaf() {
  const bread = new T.Group();
  const body = new T.Mesh(oval, crust);
  body.scale.set(.065, .032, .036);
  bread.add(body);
  for (const x of [-.027, 0, .027]) {
    const cut = new T.Mesh(oval, cream);
    cut.position.set(x, .029 - Math.abs(x) * .1, 0);
    cut.scale.set(.005, .005, .023);
    cut.rotation.y = .45;
    bread.add(cut);
  }
  return bread;
}

function breadSlot(i: number) {
  return new T.Vector3(.214, .18 + .064 * Math.floor(i / 3), (i % 3 - 1) * .085);
}

export function stockedBread(count: number) {
  const stock = new T.Group();
  stock.rotation.y = stallFront;
  for (let i = 0; i < Math.min(6, count); i++) {
    const bread = loaf();
    bread.position.copy(breadSlot(i));
    stock.add(bread);
  }
  return stock;
}

// De voorraad wordt pas bij aflevering definitief omgezet. Bij annuleren liggen de schoven weer in de kist.
const picked = new WeakMap<Placed, Batch>();
export function grainOnDisplay(stall: Placed) {
  const batch = picked.get(stall);
  const n = stall.food?.graan ?? 0;
  if (!batch) return n;
  return n - (batch.phase !== 'ophalen' || batch.time > .77 ? 2 : batch.time > .25 ? 1 : 0);
}

export function startBatch(map: StadMap, pair: Pair, id: string): Batch | null {
  const plan = bakingPlan(map, [standingOn(pair[0]), standingOn(pair[1])], id);
  if (!plan) return null;
  assignRoutes(map, pair, plan.routes, plan.stall.anchor);
  const left = approachCrate(pair, plan.stall, 0);
  const n = Math.min(6, plan.stall.food!.graan);
  const targets = pair.map((_, i) => world(plan.stall, grainSlot(n - 2 + (i === left ? 0 : 1)).position));
  return { plan, phase: 'ophalen', time: 0, left, targets, home: [] };
}

export function releaseBatch(pair: Pair, batch: Batch) {
  picked.delete(batch.plan.stall);
  holdDoor(batch.plan.mill, -1, false);
  for (const p of pair) {
    p.away = false;
    p.batch = undefined;
  }
}

function walk(p: Baker, mill: Placed, positions: number[][], yaw: number) {
  const trip = p.trip!;
  const points = positions.map(([x, z]) => world(mill, new T.Vector3(x, z < .31 ? .033 : .006, z)));
  trip.points.push(...points);
  trip.goal = { feet: points[points.length - 1], height: 0, yaw: angle(mill) + yaw };
  trip.settled = false;
}

// Elke overgang wacht tot beide looproutes klaar zijn, ook bij het passeren van de deur.
export function stepBatch(map: StadMap, pair: Pair, batch: Batch, order: BreadOrder, dt: number) {
  const { mill, stall, toMill } = batch.plan;
  const [a, b] = pair;
  batch.time += dt;
  const next = (phase: Phase) => { batch.time = 0; batch.phase = phase; };
  switch (batch.phase) {
    case 'ophalen':
      picked.set(stall, batch);
      a.batch = b.batch = batch;
      if (batch.time < 1.8) return;
      batch.home = pair.map(p => p.trip!.trail.slice(0, -1));
      assignRoutes(map, pair, [toMill, toMill], mill.anchor);
      walk(a, mill, [[0, .54]], Math.PI);
      walk(b, mill, [[-.13, .71]], Math.PI);
      next('naar molen');
      break;
    case 'naar molen':
      holdDoor(mill, -1, true);
      if (batch.time < .32) return;
      walk(a, mill, [[0, .29], [0, .09]], Math.PI);
      next('eerste binnen');
      break;
    case 'eerste binnen':
      a.away = true;
      walk(b, mill, [[0, .54], [0, .29], [0, .09]], Math.PI);
      next('tweede binnen');
      break;
    case 'tweede binnen':
      b.away = true;
      holdDoor(mill, -1, false);
      next('malen');
      break;
    case 'malen':
      if (batch.time < 4) return;
      holdDoor(mill, -1, true);
      if (batch.time < 4.35) return;
      a.away = false;
      walk(a, mill, [[0, .29], [0, .47], [.37, .47]], Math.PI + .48);
      next('eerste buiten');
      break;
    case 'eerste buiten':
      b.away = false;
      walk(b, mill, [[0, .29], [0, .49], [.19, .47]], Math.PI - .52);
      next('tweede buiten');
      break;
    case 'tweede buiten':
      holdDoor(mill, -1, false);
      next('bakken');
      break;
    case 'bakken': {
      if (batch.time < 6.2) return;
      const back = toMill.slice().reverse();
      assignRoutes(map, pair, [back, back], stall.anchor);
      pair.forEach((p, i) => {
        p.trip!.points.unshift(world(mill, new T.Vector3(i ? -.1 : .11, .006, .84)));
      });
      const left = approachCrate(pair, stall, .214);
      const count = Math.min(4, stall.food!.brood);
      batch.targets = pair.map((_, i) => world(stall, breadSlot(count + (i === left ? 0 : 1))));
      next('afleveren');
      break;
    }
    case 'afleveren':
      if (batch.time < 2.25) return;
      releaseBatch(pair, batch);
      pair.forEach((p, i) => {
        p.trip!.trail = batch.home[i];
        goBack(p);
      });
      order.deliver(stall.id);
  }
}

const doughMat = new T.MeshStandardMaterial({ color: 0xffe6bd });
const smooth = T.MathUtils.smoothstep;
export function bakerTools(model: T.Object3D, second: boolean) {
  const rig = new T.Group(), grain = sheaf(), bread = loaf();
  const dough = new T.Mesh(oval, doughMat);
  dough.scale.set(.044, .026, .035);
  rig.add(grain, bread, dough);
  const arm = model.getObjectByName('BovenarmR')!;
  const elbow = model.getObjectByName('OnderarmR')!;
  const chest = model.getObjectByName('Borst')!;
  const hand = model.getObjectByName('HandR')!;
  const grip = new T.Vector3(), target = new T.Vector3(), turn = new T.Quaternion(), inverse = turn.clone();
  function pose(batch: Batch) {
    const { phase, time, plan } = batch;
    const i = second ? 1 : 0;
    const picking = phase === 'ophalen', delivering = phase === 'afleveren';
    const baking = phase === 'bakken';
    const t = time - i * .65;
    const insert = smooth(t, .12, 1.22);
    const remove = smooth(t, 3.96, 5.12);
    const place = picking ? 1 - smooth(t, .25, 1.14) : delivering ? smooth(t, .3, 1.15)
      : baking ? insert - remove : 0;
    const grainInHand = picking || phase === 'naar molen' || phase === 'eerste binnen' || phase === 'tweede binnen';
    rig.visible = phase !== 'malen';
    grain.visible = grainInHand && (!picking || t >= .25);
    bread.visible = delivering || (baking && t >= 3.96);
    dough.visible = !grainInHand && !delivering && (!baking || t < 1.22);
    const moving = Math.sin(place * Math.PI);
    const hold = 1 - place;
    chest.rotateX(.44 * moving);
    arm.rotateX(-1.05 * hold - .83 * moving);
    elbow.rotateX(-.6 * hold - .35 * moving);
    rig.worldToLocal(hand.getWorldPosition(grip));
    const prop = grainInHand ? grain : bread.visible ? bread : dough;
    prop.position.copy(grip);
    prop.rotation.set(0, 0, grainInHand ? .97 : 0);
    if (!place) return;
    if (baking) {
      target.set(.29, .146, .323);
      world(plan.mill, target);
    } else target.copy(batch.targets[i]);
    prop.position.lerp(rig.worldToLocal(target), place);
    prop.position.y += (baking ? .025 : .115) * moving;
    rig.getWorldQuaternion(inverse).invert();
    turn.setFromAxisAngle(up, angle(baking ? plan.mill : plan.stall));
    if (picking) turn.multiply(grainSlot(0).rotation);
    prop.quaternion.slerp(turn.premultiply(inverse), place);
  }
  return { rig, pose, hide: () => { rig.visible = false; } };
}
