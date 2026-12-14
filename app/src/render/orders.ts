import * as THREE from 'three';
import { Hex, hexKey, hexToPoint, pointToHex } from '../core/hex';
import { StadMap, itemAt } from '../core/map';
import { Order, meetingRoutes } from '../core/meeting';
import { MODEL_META } from './models.generated';
import { PATH_HEIGHT } from './terrainGeometry';

const UP = new THREE.Vector3(0, 1, 0);
export const DECK_HEIGHT = 0.16;

export function campSeats(center: Hex, rotation: number) {
  const { u, v } = hexToPoint(center);
  const angle = rotation * Math.PI / 3;
  return MODEL_META.kampvuur.seats.map(({ position, facing }, index) => {
    const forward = new THREE.Vector3(...facing).applyAxisAngle(UP, angle);
    const feet = new THREE.Vector3(...position).applyAxisAngle(UP, angle)
      .add(new THREE.Vector3(u, 0, -v)).addScaledVector(forward, 0.06435);
    feet.y = 0;
    return { key: hexKey(center) + '/' + index, feet, height: position[1], yaw: Math.atan2(forward.x, forward.z) };
  });
}

function centerOf(map: StadMap, h: Hex) {
  const p = hexToPoint(h);
  return new THREE.Vector3(p.u, itemAt(map, h)?.type === 'brug' ? DECK_HEIGHT : PATH_HEIGHT, -p.v);
}

type Target = { feet: THREE.Vector3; yaw: number; height: number };
export type Trip = {
  points: THREE.Vector3[];
  trail: THREE.Vector3[];
  goal: Target;
  original: Target;
  bend: number;
  settled: boolean;
  returning: boolean;
};
export type Participant = { group: THREE.Group; seated: number; trip?: Trip };

function bearing(a: THREE.Vector3, b: THREE.Vector3) {
  return Math.atan2(b.x - a.x, b.z - a.z);
}
function turn(a: number, b: number) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

// Volg de binnenkant van de stammen. De kortste rechte lijn kan door het vuur gaan.
export function aroundFire(center: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) {
  const start = bearing(center, from);
  const delta = turn(start, bearing(center, to));
  const steps = Math.ceil(Math.abs(delta) / (Math.PI / 6));
  const arc: THREE.Vector3[] = [];
  for (let i = 1; i < steps; i++) {
    const a = start + delta * i / steps;
    arc.push(new THREE.Vector3(center.x + 0.24 * Math.sin(a), 0, center.z + 0.24 * Math.cos(a)));
  }
  return arc;
}

function beside(center: THREE.Vector3, toward: THREE.Vector3, offset: number) {
  const a = bearing(center, toward);
  return new THREE.Vector3(center.x + 0.38 * Math.sin(a) + offset * Math.cos(a), PATH_HEIGHT,
    center.z + 0.38 * Math.cos(a) - offset * Math.sin(a));
}

/** Tegel waar een bewoner nu staat. */
export function standingOn(p: Participant): Hex {
  return pointToHex({ u: p.group.position.x, v: -p.group.position.z });
}

export function assignOrder(map: StadMap, pair: [Participant, Participant], order: Order) {
  const routes = meetingRoutes(map, [standingOn(pair[0]), standingOn(pair[1])], order);
  if (!routes) return false;
  return assignRoutes(map, pair, routes);
}

/**
 * Stuur het duo langs deze routes. Met `face` gaan ze naast elkaar staan met hun gezicht
 * naar die tegel (werken aan een taak, zie render/work.ts); anders tegenover elkaar.
 */
export function assignRoutes(map: StadMap, pair: [Participant, Participant], routes: Hex[][], face?: Hex, solo?: 1 | 2) {
  const positions = pair.map(p => p.group.position);
  const h = routes[0][routes[0].length - 1];
  const center = centerOf(map, h);
  const destination = itemAt(map, h);
  const dock = destination?.type === 'vistent';
  const camp = destination?.type === 'kampvuur' ? destination : undefined;
  if (dock) center.y = .035;
  const approaches = routes.map((path, i) => path.length < 2 ? positions[i] : centerOf(map, path[path.length - 2]));
  const shared = approaches[0].distanceTo(approaches[1]) < 0.01;
  // Houd bij een gedeelde toegang dezelfde loopvolgorde aan, ook op de terugweg.
  const forward = bearing(approaches[0], center);
  const side = new THREE.Vector3(Math.cos(forward), 0, -Math.sin(forward));
  const laneSign = positions[0].clone().sub(positions[1]).dot(side) < 0 ? -1 : 1;
  const yaw = shared ? forward - laneSign * Math.PI / 2 : bearing(approaches[0], approaches[1]);
  const facing = face && centerOf(map, face);
  const toward = facing && bearing(center, facing);
  const goals: Target[] = camp ? campSeats(h, camp.rotation) : toward !== undefined ? [-1, 1].map(s => ({
    feet: center.clone()
      .addScaledVector(new THREE.Vector3(Math.sin(toward), 0, Math.cos(toward)), dock ? .49 : .16)
      .addScaledVector(new THREE.Vector3(Math.cos(toward), 0, -Math.sin(toward)), 0.11 * s),
    height: 0, yaw: toward,
  })) : [yaw, yaw + Math.PI].map(a => ({
    feet: center.clone().addScaledVector(new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), -0.15),
    height: 0, yaw: a,
  }));
  const arrivals = shared ? positions : approaches;
  const cost = (i: number) => goals[i].feet.distanceTo(arrivals[0]) + goals[1 - i].feet.distanceTo(arrivals[1]);
  if (cost(1) < cost(0)) goals.reverse();
  pair.forEach((p, i) => {
    if (solo && solo !== i + 1) return;
    const path = routes[i], goal = goals[i], pos = positions[i].clone();
    const before = p.trip;
    const points: THREE.Vector3[] = [];
    const origin = centerOf(map, path[0]);
    const lane = (i === 0 ? 0.095 : -0.095) * laneSign;
    if (path.length > 1 && itemAt(map, path[0])?.type === 'kampvuur') {
      const exit = beside(origin, centerOf(map, path[1]), lane);
      points.push(...aroundFire(origin, pos, exit), exit);
    }
    for (let k = 1; k < path.length - 1; k++) {
      const v = centerOf(map, path[k]);
      const a = bearing(v, centerOf(map, path[k + 1]));
      v.x += lane * Math.cos(a);
      v.z -= lane * Math.sin(a);
      points.push(v);
    }
    if (camp) {
      if (path.length > 1) points.push(beside(center, approaches[i], -lane));
      points.push(...aroundFire(center, points[points.length - 1] ?? pos, goal.feet));
    }
    if (dock) {
      // Loop vanaf de zijkant langs het tentdoek en vervolgens over de planken.
      const forwardDock = new THREE.Vector3(Math.sin(goal.yaw), 0, Math.cos(goal.yaw));
      const across = new THREE.Vector3(Math.cos(goal.yaw), 0, -Math.sin(goal.yaw));
      const sign = approaches[i].clone().sub(center).dot(across) < 0 ? -1 : 1;
      points.push(center.clone().addScaledVector(across, sign * .35).addScaledVector(forwardDock, .12),
        goal.feet.clone().addScaledVector(forwardDock, -.25));
    }
    const originItem = itemAt(map, path[0]);
    if (originItem?.type === 'vistent' && !dock) {
      const out = new THREE.Vector3(0,0,-1).applyAxisAngle(UP, originItem.rotation * Math.PI / 3);
      const side = new THREE.Vector3(out.z,0,-out.x);
      const sign = (points[0] ?? goal.feet).clone().sub(origin).dot(side) < 0 ? -1 : 1;
      points.unshift(pos.clone().addScaledVector(out, -.25), origin.clone().addScaledVector(side, .35 * sign).addScaledVector(out, .12));
    }
    points.push(goal.feet);
    const same = pos.distanceTo(goal.feet) < 0.01;
    const original = before?.original ?? { feet: pos, yaw: p.group.rotation.y, height: p.seated };
    const trail = before?.trail ?? [];
    if (!trail.length || pos.distanceTo(trail[trail.length - 1]) > 0.001) trail.push(pos);
    p.trip = { points: same ? [] : points, trail, original, goal, settled: false,
      returning: false, bend: before?.bend ?? (p.seated ? 0.85 : 0) };
  });
  return true;
}

export function goBack(p: Participant) {
  const trip = p.trip!;
  trip.returning = true;
  trip.goal = trip.original;
  trip.points = p.group.position.distanceTo(trip.original.feet) < 0.01 ? [] : trip.trail.slice().reverse();
  if (trip.points.length && trip.points[0].distanceTo(p.group.position) < 0.001) {
    trip.points.shift();
    trip.trail.pop();
  }
  trip.settled = false;
}

// Beweeg het bestaande model. De gewone wandelroute hervat pas op het vertrekpunt.
export function stepTrip(p: Participant, dt: number, speed: number) {
  const trip = p.trip!;
  const g = p.group;
  const next = trip.points[0];
  const target = next ? bearing(g.position, next) : trip.goal.yaw;
  if (next && trip.bend > 0) {
    trip.bend = Math.max(0, trip.bend - dt);
    return false;
  }
  const delta = turn(g.rotation.y, target);
  g.rotation.y += THREE.MathUtils.clamp(delta, -dt * 9, dt * 9);
  if (next) {
    if (Math.abs(delta) > 0.7) return false;
    const distance = g.position.distanceTo(next);
    if (distance <= dt * speed) {
      g.position.copy(next);
      trip.points.shift();
      if (trip.returning) trip.trail.pop();
      else {
        const previous = trip.trail.findIndex(v => v.distanceTo(next) < 0.01);
        if (previous < 0) trip.trail.push(next);
        else trip.trail.length = previous + 1;
      }
    } else {
      g.position.lerp(next, dt * speed / distance);
    }
    return true;
  }
  if (Math.abs(delta) > 0.05) return false;
  if (trip.goal.height) trip.bend = Math.min(0.85, trip.bend + dt);
  trip.settled = !trip.goal.height || trip.bend >= 0.85;
  return false;
}
