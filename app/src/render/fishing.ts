import { hexToPoint } from '../core/hex';
import type { Placed } from '../core/map';
import type { Participant } from './orders';
import * as T from 'three';
import { PATH_HEIGHT, WATER_LEVEL } from './terrainGeometry';

const smooth = T.MathUtils.smoothstep;
const ball = new T.SphereGeometry(1, 8, 6);
const pole = new T.CylinderGeometry(1, 1, 1, 7);
const ripple = new T.RingGeometry(.92, 1, 28);
const paint = (color: number) => new T.MeshStandardMaterial({ color, flatShading: true });
const silver = paint(0x9aced3), teal = paint(0x246e7a), ink = paint(0x182833);
const ivory = paint(0xffefd0), red = paint(0xeb5030), wood = paint(0xc58a44);
const water = new T.MeshBasicMaterial({ color: 0xc3fafa, transparent: true, opacity: .72 });
const thread = new T.MeshBasicMaterial({ color: 0xfff2d0 });
const up = new T.Vector3(0, 1, 0);

function part(parent: T.Group, material: T.Material, x: number, y: number, z: number,
  w: number, h: number, d: number, geometry: T.BufferGeometry = ball) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

export function fishModel() {
  const fish = new T.Group();
  part(fish, silver, 0, 0, 0, .068, .028, .021);
  part(fish, teal, 0, .013, 0, .059, .019, .019);
  for (const sign of [-1, 1]) {
    part(fish, teal, -.068, sign * .013, 0, .026, .011, .005).rotation.z = -sign * .62;
    part(fish, ink, .041, .006, sign * .017, .006, .006, .004);
  }
  return fish;
}

// Dezelfde kistcoördinaten voor de losse vangst en het opgeslagen model.
export const stallFront = Math.PI * 2 / 3;
const crateX = -.214;
function slot(i: number) {
  return {
    position: new T.Vector3(crateX, .165 + Math.floor(i / 3) * .043, (i % 3 - 1) * .085),
    rotation: new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, 0, i % 2 ? 3.04 : .12)),
  };
}

export const UNLOAD_SECONDS = 2.25;
export type Unload = ReturnType<typeof unloadTarget>;

export function unloadTarget(stall: Placed, index: number) {
  const { u, v } = hexToPoint(stall.anchor);
  const origin = new T.Vector3(u, 0, -v);
  const rotation = new T.Quaternion().setFromAxisAngle(up, stallFront + stall.rotation * Math.PI / 3);
  // Een volle kist toont de laatste twee vissen op de bovenste laag.
  const target = slot(Math.min(stall.food?.vis ?? 0, 4) + index);
  target.position.applyQuaternion(rotation).add(origin);
  target.rotation.premultiply(rotation);
  return { ...target, seconds: 0 };
}

// Verleng de route vanaf de aangrenzende tegel tot aan de open kant van de kraam.
// De beide voetenparen blijven buiten de vlonder, ook bij een diagonale aankomst.
export function approachCrate(pair: [Participant, Participant], stall: Placed, centerX = crateX, solo?: 1 | 2) {
  const { u, v } = hexToPoint(stall.anchor);
  const origin = new T.Vector3(u, 0, -v);
  const angle = stallFront + stall.rotation * Math.PI / 3;
  const local = pair.map(p => (solo ? pair[solo - 1] : p).trip!.goal.feet.clone().sub(origin).applyAxisAngle(up, -angle));
  const side = local[0].z + local[1].z > 0 ? 1 : -1;
  const left = local[0].x < local[1].x ? 0 : 1;
  pair.forEach((p, i) => {
    if (solo && i + 1 !== solo) return;
    const trip = p.trip!;
    const x = solo ? centerX : centerX + (i === left ? -.081 : .107);
    const feet = new T.Vector3(x, PATH_HEIGHT, side * .328).applyAxisAngle(up, angle).add(origin);
    const yaw = angle + Math.atan2(centerX - x, -side * .27);
    trip.points.push(feet);
    trip.goal = { feet, yaw, height: 0 };
  });
  return left;
}

export function stockedFish(count: number) {
  const crate = new T.Group();
  crate.rotation.y = stallFront;
  for (let i = 0; i < Math.min(count, 6); i++) {
    const fish = fishModel();
    const target = slot(i);
    fish.position.copy(target.position);
    fish.quaternion.copy(target.rotation);
    crate.add(fish);
  }
  return crate;
}

export const FISH_SECONDS = 8.5;
export function tackle(model: T.Object3D, second: boolean) {
  const rig = new T.Group(), gear = new T.Group(), fish = fishModel();
  rig.add(gear, fish);
  rig.visible = false;
  const hand = model.getObjectByName('HandR')!;
  const arm = model.getObjectByName('BovenarmR')!;
  const forearm = model.getObjectByName('OnderarmR')!;
  const rod = part(gear, wood, 0, 0, 0, .006, 1, .006, pole);
  const line = part(gear, thread, 0, 0, 0, .0016, 1, .0016, pole);
  const float = part(gear, red, 0, 0, 0, .018, .026, .018);
  const cap = part(gear, ivory, 0, 0, 0, .014, .012, .014);
  const ring = new T.Mesh(ripple, water);
  ring.rotation.x = -Math.PI / 2;
  gear.add(ring);
  const grip = new T.Vector3(), tip = grip.clone(), delta = grip.clone(), hook = grip.clone();
  function link(mesh: T.Mesh, a: T.Vector3, b: T.Vector3) {
    delta.subVectors(b, a);
    mesh.scale.y = delta.length();
    mesh.position.lerpVectors(a, b, .5);
    mesh.quaternion.setFromUnitVectors(up, delta.normalize());
  }
  // Na de rustpose of loopclip. Alle afstanden zijn lokaal ten opzichte van de voeten.
  const destination = new T.Vector3(), orientation = new T.Quaternion();
  const chest = model.getObjectByName('Borst')!;
  const head = model.getObjectByName('Hoofd')!;
  function pose(seconds: number, carrying: boolean, unload?: Unload) {
    const t = Math.max(0, seconds - (second ? .86 : 0));
    const cast = smooth(t, .45, 1.3);
    const bite = smooth(t, 4.42, 4.75);
    const lift = smooth(t, 4.8, 6.05);
    const reach = smooth(t, 6.05, 7.3);
    const nibble = smooth(t, 3.3, 4.2) * (1 - lift) * Math.sin(t * 18);
    const tug = Math.sin(Math.PI * lift);
    const wind = Math.sin(Math.PI * smooth(t, 0, .88));
    rig.visible = true;
    gear.visible = !carrying && reach < 1;
    const time = unload ? unload.seconds - (second ? .76 : 0) : 0;
    if (unload) {
      const extend = smooth(time, 0, .55) * (1 - smooth(time, .9, 1.38));
      chest.rotateX(.34 * extend);
      head.rotateX(.22 * extend);
      arm.rotateX(-1.35 * extend);
      forearm.rotateX(-.87 * extend);
    } else if (!carrying) {
      chest.rotateX(.15 * cast + .09 * bite - .26 * lift - .14 * tug);
      chest.rotateY((second ? -1 : 1) * (.13 * wind + .19 * tug));
      arm.rotateX(-.6 - .35 * cast - .41 * wind - .3 * lift);
      forearm.rotateX(-.56 - .25 * wind - .28 * lift - .32 * tug);
      head.rotateX(.13 * cast + .04 * Math.sin(t * 3));
    }
    rig.worldToLocal(hand.getWorldPosition(grip));
    fish.visible = carrying || lift > .04;
    fish.rotation.set(.14, .3, 1.45 + .22 * Math.sin(t * 23));
    if (carrying) {
      fish.position.copy(grip);
      fish.position.y -= .055;
      if (unload) {
        // Eerst boven de rand tillen, dan loslaten en in het eigen vak laten zakken.
        const lift = smooth(time, .08, .55);
        const place = smooth(time, .46, 1.06);
        rig.worldToLocal(destination.copy(unload.position));
        rig.getWorldQuaternion(orientation).invert().multiply(unload.rotation);
        fish.position.y += .095 * lift;
        fish.position.lerp(destination, place);
        fish.position.y += .086 * Math.sin(Math.PI * place);
        fish.quaternion.slerp(orientation, smooth(time, .25, .92));
      }
      return;
    }
    const angle = 1.06 + .83 * wind - .79 * cast + .88 * lift + .27 * tug + .045 * nibble;
    tip.set(0, .41 * Math.sin(angle), .41 * Math.cos(angle)).add(grip);
    link(rod, grip, tip);
    const level = WATER_LEVEL - .035;
    const bob = level + .012 + .008 * Math.sin(t * 6) - .055 * bite + .017 * nibble;
    float.position.set(grip.x, T.MathUtils.lerp(tip.y - .1, bob, cast) + .28 * Math.sin(Math.PI * cast),
      T.MathUtils.lerp(tip.z, .56, cast));
    float.position.lerp(hook.set(0, -.18, .04).add(tip), lift).lerp(grip, reach);
    float.position.y += .14 * tug;
    cap.position.copy(float.position);
    cap.position.y += .02;
    link(line, tip, float.position);

    fish.position.copy(float.position);
    fish.position.y -= .06;
    ring.position.set(grip.x, level + .004, .56);
    ring.visible = cast === 1 && lift < .45;
    ring.scale.setScalar(.028 + .12 * ((t * (bite ? 2 : .8)) % 1));
  }
  return { rig, pose, hide: () => { rig.visible = false; } };
}
