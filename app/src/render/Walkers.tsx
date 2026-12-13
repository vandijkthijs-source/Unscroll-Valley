/**
 * Bewoners (Teun) die over het padennet van gebouw naar gebouw wandelen.
 * Ze volgen de routes uit core/routes.ts; verandert de kaart onder hun
 * voeten, dan kiezen ze een nieuwe route.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { speechBubble } from './bubbles';
import { entrance, holdDoor, passage, VISIT_TIME } from './doors';
import { converse, resident } from './resident';

import { connects } from '../core/autotile';
import { Hex, dirAngle, dirBetween, hexKey, hexToPoint } from '../core/hex';
import { Placed, StadMap, connectorsOf, def, isReady, itemAt } from '../core/map';
import { destinations, findRoute, reachableDestinations } from '../core/routes';
import type { Order } from '../core/meeting';
import { aroundFire, assignOrder, campSeats, DECK_HEIGHT, goBack, Participant, stepTrip } from './orders';
import { REST_SECONDS, sittingPose } from './sitting';
import { useModel } from './models';
import { PATH_HEIGHT } from './terrainGeometry';

const SPEED = 0.42; // hex per seconde
const PAUSE = 1.6; // seconden bij de deur

type Walk = {
  route: Hex[];
  points: THREE.Vector3[];
  seg: number;
  t: number;
  pause: number;
  indoors?: { item: Placed; time: number };
  visit?: ReturnType<typeof campVisit>;
};

function campVisit(center: Hex, rotation: number, entry: THREE.Vector3, occupied: Map<string, number>) {
  const seats = campSeats(center, rotation).sort((a, b) => a.feet.distanceTo(entry) - b.feet.distanceTo(entry));
  const seat = seats.find(s => !occupied.has(s.key)) ?? seats[0];
  const { u, v } = hexToPoint(center);
  const points = [entry, ...aroundFire(new THREE.Vector3(u, 0, -v), entry, seat.feet), seat.feet];
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++) path.add(new THREE.LineCurve3(points[i - 1], points[i]));
  const last = points[points.length - 2];
  const approach = Math.atan2(seat.feet.x - last.x, seat.feet.z - last.z);
  return { ...seat, rotation, approach, path, duration: path.getLength() / SPEED, time: 0 };
}

/** Aankomstpunt bij een bestemming: bij de deur, of bij het kampvuur aan de kant van het pad. */
function doorPoint(map: StadMap, building: Hex, via?: Hex): THREE.Vector3 {
  const p = hexToPoint(building);
  const item = itemAt(map, building);
  const side = via ? dirBetween(building, via) : null;
  const door = side ?? (item ? connectorsOf(item)[0] ?? 0 : 0);
  const a = dirAngle(door);
  const entry = item && entrance(item.type);
  const reach = entry ? 0.54 : 0.3;
  const offset = entry?.x ?? 0;
  return new THREE.Vector3(p.u + Math.cos(a) * reach - Math.sin(a) * offset, PATH_HEIGHT,
    -p.v - Math.sin(a) * reach - Math.cos(a) * offset);
}

function routePoints(map: StadMap, route: Hex[]): THREE.Vector3[] {
  return route.map((h, i) => {
    const item = itemAt(map, h);
    if ((i === 0 || i === route.length - 1) && item && def(item).walk === 'bestemming') {
      return doorPoint(map, h, route[i === 0 ? 1 : i - 1]);
    }
    const p = hexToPoint(h);
    // over de brug loopt de route via het hogere brugdek
    const onBridge = item?.type === 'brug';
    return new THREE.Vector3(p.u, onBridge ? DECK_HEIGHT : PATH_HEIGHT, -p.v);
  });
}

function stillWalkable(map: StadMap, route: Hex[], from: number): boolean {
  for (let i = Math.max(0, from); i + 1 < route.length; i++) {
    const next = itemAt(map, route[i + 1]);
    if (next && !isReady(next)) return false;
    const d = dirBetween(route[i], route[i + 1]);
    if (d === null || !connects(map, route[i], d)) return false;
  }
  return true;
}

function planFrom(map: StadMap, start: Hex, rand: () => number): Walk | null {
  const options = reachableDestinations(map, start);
  if (options.length === 0) return null;
  const goal = options[Math.floor(rand() * options.length)];
  const route = findRoute(map, start, goal);
  if (!route) return null;
  return { route, points: routePoints(map, route), seg: 0, t: 0, pause: PAUSE * rand() };
}

/** Kleine voorspelbare toevalsgenerator, zodat elke bewoner zijn eigen ritme heeft. */
function makeRng(seed: number): () => number {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

type Encounter = Participant & { inside: boolean; chat: number; until: number; ready: number; moving: boolean; reply: boolean };
type Crowd = Map<number, Encounter>;

function Walker({ map, seed, occupied, crowd, home }: { home?: Placed; crowd: Crowd; map: StadMap; seed: number; occupied: Map<string, number> }) {
  const gltf = useModel('teun');
  const { obj, mixer, sit, stride, bubble } = useMemo(() => {
    const o = resident(gltf.scene, seed === 2);
    const m = new THREE.AnimationMixer(o);
    const sit = sittingPose(o);
    const stride = gltf.animations[0] && m.clipAction(gltf.animations[0]).play();
    return { obj: o, mixer: m, sit, stride, bubble: speechBubble(o) };
  }, [gltf, seed]);

  const rand = useMemo(() => makeRng(seed), [seed]);
  const homeSeat = useMemo(() => home && campSeats(home.anchor, home.rotation)[seed - 1], [home, seed]);

  const walk = useRef<Walk | null>(null);
  const mapRef = useRef(map);
  const group = useRef<THREE.Group>(null);

  useEffect(() => {
    const person: Encounter = { group: group.current!, seated: 0, inside: false, chat: -1, until: 0, ready: 0, moving: false, reply: false };
    const current = walk;
    crowd.set(seed, person);
    return () => {
      crowd.delete(seed);
      const door = current.current?.indoors;
      if (door) holdDoor(door.item, seed, false);
    };
  }, [crowd, seed]);

  useEffect(() => () => {
    for (const [key, owner] of occupied) if (owner === seed) occupied.delete(key);
  }, [occupied, seed]);

  // nieuwe kaart: huidige route controleren, anders opnieuw plannen
  useEffect(() => {
    mapRef.current = map;
    const w = walk.current;
    if (w?.indoors && itemAt(map, w.indoors.item.anchor) !== w.indoors.item) {
      holdDoor(w.indoors.item, seed, false);
      w.indoors = undefined;
    }
    if (!home && w && stillWalkable(map, w.route, w.visit ? 0 : Math.min(w.seg, w.route.length - 2))
        && (!w.visit || (itemAt(map, w.route[w.route.length - 1])?.type === 'kampvuur'
          && itemAt(map, w.route[w.route.length - 1])?.rotation === w.visit.rotation))) {
      w.points = routePoints(map, w.route);
      return;
    }
    if (w?.indoors) holdDoor(w.indoors.item, seed, false);
    if (w?.visit) {
      if (occupied.get(w.visit.key) === seed) occupied.delete(w.visit.key);
      stride?.reset().play();
    }
    if (home) {
      walk.current = null;
      return;
    }
    const starts = destinations(map).filter(h => reachableDestinations(map, h).length > 0);
    if (starts.length === 0) {
      walk.current = null;
      return;
    }
    const start = starts[(seed - 1) % starts.length];
    walk.current = planFrom(map, start, rand);
  }, [map, rand, seed, stride, occupied, home]);

  useFrame(({ clock, camera }, rawDt) => {
    bubble(-1, false, camera.zoom, false);
    const g = group.current;
    const w = walk.current;
    if (!g) return;
    const person = crowd.get(seed);
    if (person) person.moving = false;
    const dt = Math.min(rawDt, 0.1);
    g.visible = !!w || !!home || !!person?.trip;
    if (person?.trip) {
      const trip = person.trip;
      if (stepTrip(person, dt, SPEED)) {
        stride?.play();
        mixer.update(dt);
      } else {
        stride?.stop();
        sit(trip.bend, trip.goal.height || trip.original.height || 0.058);
        if (person.chat >= 0) {
          converse(obj, person.chat, seed === 2);
          bubble(person.chat, seed === 2, camera.zoom, !!trip.goal.height);
        }
      }
      return;
    }
    if (person) {
      person.seated = 0;
      person.inside = false;
    }
    if (homeSeat) {
      const seat = homeSeat;
      if (person) person.seated = seat.height;
      stride?.stop();
      g.position.copy(seat.feet);
      g.rotation.y = seat.yaw;
      sit(2.5 + 1.4 * Math.sin(clock.elapsedTime * 0.85 + seed * 2.4), seat.height);
      converse(obj, clock.elapsedTime, seed === 2);
      bubble(clock.elapsedTime, seed === 2, camera.zoom, true);
      return;
    }
    if (!w) return;
    if (w.pause > 0) {
      w.pause -= dt;
      g.visible = w.seg === 0 && w.t === 0 ? w.pause < PAUSE * 0.5 : true;
      g.position.copy(w.points[Math.min(w.seg, w.points.length - 1)]);
      return;
    }
    const a = w.points[w.seg];
    const b = w.points[w.seg + 1];
    if (!b) {
      // aangekomen: even binnen, dan verder vanaf dit gebouw
      const here = w.route[w.route.length - 1];
      const item = itemAt(mapRef.current, here);
      if (item?.type === 'kampvuur') {
        const visit = w.visit ??= campVisit(here, item.rotation, a, occupied);
        const owner = occupied.get(visit.key);
        if (owner !== undefined && owner !== seed) {
          g.position.copy(a);
          stride?.stop();
          sit(0, visit.height);
          return;
        }
        occupied.set(visit.key, seed);
        visit.time += dt;
        const { duration, feet, yaw, approach, time } = visit;
        const turnTime = 0.4;
        const total = 2 * (duration + turnTime) + REST_SECONDS;
        const remaining = total - time;
        const edge = Math.min(time, remaining);
        if (remaining <= 0) {
          occupied.delete(visit.key);
          // Terug via dezelfde kant, zodat Teun nooit dwars door het vuur loopt.
          const route = [...w.route].reverse();
          if (stillWalkable(mapRef.current, route, 0)) {
            walk.current = { route, points: routePoints(mapRef.current, route), seg: 0, t: 0, pause: 0 };
            return;
          }
        } else if (edge < duration) {
          const progress = edge / duration;
          g.position.copy(visit.path.getPoint(progress));
          const facing = visit.path.getTangent(progress);
          g.rotation.y = Math.atan2(facing.x, facing.z) + (remaining < duration ? Math.PI : 0);
          stride?.play();
          mixer.update(dt);
          return;
        } else {
          stride?.stop();
          g.position.copy(feet);
          const from = approach + (time > total / 2 ? Math.PI : 0);
          const delta = Math.atan2(Math.sin(yaw - from), Math.cos(yaw - from));
          g.rotation.y = from + delta * THREE.MathUtils.smoothstep(edge - duration, 0, turnTime);
          sit(time - duration - turnTime, visit.height);
          if (person && edge > duration + turnTime) person.seated = visit.height;
          if (occupied.has(hexKey(here) + '/' + (visit.key.endsWith('/0') ? 1 : 0))) {
            const second = visit.key.endsWith('/1');
            converse(obj, clock.elapsedTime, second);
            bubble(clock.elapsedTime, second, camera.zoom, true);
          }
          return;
        }
      }
      const entry = item && entrance(item.type);
      if (entry && item) {
        const visit = w.indoors ??= { item, time: 0 };
        visit.time += dt;
        const state = passage(visit.time, entry);
        holdDoor(item, seed, visit.time < VISIT_TIME && state.open);
        if (visit.time < VISIT_TIME) {
          const angle = dirAngle(item.rotation);
          const depth = state.distance - 0.54;
          g.position.set(a.x + depth * Math.cos(angle), state.height, a.z - depth * Math.sin(angle));
          g.rotation.y = angle + (state.exiting ? Math.PI / 2 : -Math.PI / 2);
          g.visible = state.visible;
          if (person) person.inside = true;
          if (state.moving) {
            stride?.play();
            mixer.update(dt);
          } else {
            stride?.stop();
            sit(0, 0.058);
          }
          return;
        }
      }
      const next = planFrom(mapRef.current, here, rand);
      walk.current = next ? { ...next, pause: 0 } : null;
      return;
    }
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const now = clock.elapsedTime;
    if (person) {
      if (now > person.ready) {
        for (const other of crowd.values()) {
          if (other === person || !other.moving || now < other.ready) continue;
          const dx = other.group.position.x - g.position.x;
          const dz = other.group.position.z - g.position.z;
          const distance = Math.hypot(dx, dz);
          const toward = Math.atan2(dx, dz);
          if (distance < 0.205 || distance > 0.32 || Math.cos(toward - yaw) < 0.92 ||
            Math.cos(toward - other.group.rotation.y) > -0.92) continue;
          person.reply = false;
          other.reply = true;
          person.until = other.until = now + 5.8;
          person.ready = other.ready = now + 14;
          break;
        }
      }
      if (now < person.until) {
        stride?.stop();
        sit(0, 0.058);
        const chatTime = now - person.until + 5.8;
        converse(obj, chatTime, person.reply);
        bubble(chatTime, person.reply, camera.zoom, false, Math.floor(person.until / 4));
        return;
      }
      person.moving = true;
    }
    stride?.play();
    const len = a.distanceTo(b) || 1e-6;
    w.t += (SPEED * dt) / len;
    if (w.t >= 1) {
      w.seg += 1;
      w.t = 0;
      return;
    }
    g.position.lerpVectors(a, b, w.t);
    // Na de begroeting stappen beide wandelaars even naar rechts.
    if (person && person.until > 0) {
      const elapsed = now - person.until;
      const side = 0.095 * THREE.MathUtils.smoothstep(elapsed, 0, 0.38) *
        (1 - THREE.MathUtils.smoothstep(elapsed, 0.94, 1.4));
      g.position.x += Math.cos(yaw) * side;
      g.position.z -= Math.sin(yaw) * side;
    }
    // het Teun-model kijkt langs +z (wangen, knopen en klompen zitten aan die kant)
    g.rotation.y = yaw;
    mixer.update(dt);
  });

  return (
    <group ref={group} name={`Bewoner-${seed}`} visible={false}>
      <primitive object={obj} />
    </group>
  );
}

export type Orders = {
  command: { order: Order } | null;
  finishOrder: (error?: string) => void;
};

export function Walkers({ map, command, finishOrder }: { map: StadMap } & Orders) {
  const crowd = useMemo<Crowd>(() => new Map(), []);
  const occupied = useMemo(() => new Map<string, number>(), []);
  const camp = [...map.items.values()].find(item => item.type === 'kampvuur');
  const home = camp && !reachableDestinations(map, camp.anchor).length ? camp : undefined;
  const n = destinations(map).length;
  const count = home ? 2 : n < 2 ? 0 : Math.min(3, Math.max(2, Math.ceil(n / 2)));
  const active = useRef<Orders['command']>(null);
  const started = useRef<StadMap | null>(null);

  // Plan samen vóór de individuele animaties. Een bewoner maakt een deurpassage eerst af.
  useFrame((_, rawDt) => {
    const first = crowd.get(1), second = crowd.get(2);
    if (!first || !second) {
      if (command && !count) finishOrder('Plaats een kampvuur of verbind twee gebouwen met een pad.');
      return;
    }
    const pair: [Encounter, Encounter] = [first, second];
    if (started.current && started.current !== map) {
      for (const p of pair) {
        p.trip = undefined;
        p.chat = -1;
      }
      active.current = started.current = null;
      finishOrder();
      return;
    }
    if (command && command !== active.current) {
      if (pair.some(p => p.inside)) return;
      if (pair.some(p => !p.group.visible)) {
        if (!home && !destinations(map).some(h => reachableDestinations(map, h).length)) {
          finishOrder('Verbind eerst twee bestemmingen.');
        }
        return;
      }
      if (!assignOrder(map, pair, command.order)) {
        finishOrder(command.order === 'Kampvuur' ? 'Geen kampvuur bereikbaar voor allebei.' : 'Geen gezamenlijke plek bereikbaar.');
        return;
      }
      active.current = command;
      started.current = map;
      for (const p of pair) {
        p.chat = -1;
        p.until = 0;
      }
    }
    if (!first.trip?.settled || !second.trip?.settled) return;
    if (first.trip.returning) {
      for (const p of pair) p.trip = undefined;
      active.current = started.current = null;
      finishOrder();
      return;
    }
    const elapsed = Math.max(0, first.chat) + Math.min(rawDt, 0.1);
    first.chat = second.chat = elapsed;
    if (elapsed >= 12.8) {
      for (const p of pair) {
        p.chat = -1;
        goBack(p);
      }
    }
  }, -1);
  return (
    <group>
      {Array.from({ length: count }, (_, i) => (
        <Walker key={i} map={map} seed={i + 1} crowd={crowd} occupied={occupied} home={home} />
      ))}
    </group>
  );
}
