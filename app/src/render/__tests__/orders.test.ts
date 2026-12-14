import { approachTree, TreeTrip } from '../treeTrip';
import * as THREE from 'three';
import { hex } from '../../core/hex';
import { placeItem } from '../../core/map';
import { grassField } from '../../core/starter';
import { okMap } from '../../core/__tests__/helpers';
import { assignOrder, campSeats, goBack, Participant, stepTrip } from '../orders';

const center = hex(0, 0);
function campers(rotation: number): [Participant, Participant] {
  const seats = campSeats(center, rotation);
  function seated(i: number) {
    const group = new THREE.Group();
    group.position.copy(seats[i].feet);
    group.rotation.y = seats[i].yaw;
    return { group, seated: seats[i].height };
  }
  return [seated(0), seated(1)];
}

function arrive(pair: Participant[]) {
  let closest = Infinity, fire = Infinity, step = 0;
  for (let frame = 0; frame < 600 && !pair.every(p => p.trip?.settled); frame++) {
    for (const p of pair) {
      const previous = p.group.position.clone();
      stepTrip(p, 1 / 30, 0.42);
      step = Math.max(step, p.group.position.distanceTo(previous));
      fire = Math.min(fire, p.group.position.length());
    }
    closest = Math.min(closest, pair[0].group.position.distanceTo(pair[1].group.position));
  }
  expect(pair.every(p => p.trip?.settled)).toBe(true);
  expect(step).toBeLessThan(0.0141);
  expect(fire).toBeGreaterThan(0.21);
  expect(closest).toBeGreaterThan(0.16);
}

it.each([0, 1, 2, 3, 4, 5])('praat en kampvuur gebruiken dezelfde bewoners in stand %i', rotation => {
  const map = okMap(placeItem(grassField(3), 'kampvuur', center, rotation));
  const pair = campers(rotation);
  const old = pair.map(p => p.group.position.clone());
  expect(assignOrder(map, pair, 'Praat')).toBe(true);
  arrive(pair);
  expect(pair[0].group.position.distanceTo(pair[1].group.position)).toBeCloseTo(0.3);
  expect(assignOrder(map, pair, 'Kampvuur')).toBe(true);
  arrive(pair);
  pair.forEach((p, i) => {
    expect(p.group.position.distanceTo(old[i])).toBeLessThan(0.01);
    expect(p.trip?.bend).toBeCloseTo(0.85);
  });
});

it('hervat na het gesprek de oorspronkelijke plek zonder te verspringen', () => {
  const map = okMap(placeItem(grassField(3), 'kampvuur', center, 0));
  const pair = campers(0);
  assignOrder(map, pair, 'Praat');
  arrive(pair);
  pair.forEach(goBack);
  arrive(pair);
  pair.forEach(p => expect(p.group.position.distanceTo(p.trip!.original.feet)).toBeCloseTo(0));
});

it('kan tijdens het lopen van opdracht wisselen', () => {
  const map = okMap(placeItem(grassField(3), 'kampvuur', center, 0));
  const pair = campers(0);
  assignOrder(map, pair, 'Praat');
  for (let frame = 0; frame < 80; frame++) pair.forEach(p => stepTrip(p, 1 / 30, 0.42));
  const before = pair.map(p => p.group.position.clone());
  expect(assignOrder(map, pair, 'Kampvuur')).toBe(true);
  pair.forEach((p, i) => expect(p.group.position.distanceTo(before[i])).toBe(0));
  arrive(pair);
});

it('loopt naar de werkpose en vanaf de eindpose terug zonder sprongen', () => {
  const map = okMap(placeItem(grassField(4), 'kampvuur', center, 0));
  const pair = campers(0);
  const old = pair.map(p => p.group.position.clone());
  const roots = pair.map((_, i) => {
    const root = new THREE.Group();
    root.position.set(i ? .34 : -.315, 0, -3);
    return root;
  });
  const tree: TreeTrip = { site: hex(0, 3), roots, phase: 'waiting' };
  approachTree(map, pair, tree);
  expect(tree.phase).toBe('walking');
  function walk() {
    for (let frame = 0; frame < 900 && !pair.every(p => p.trip?.settled); frame++) {
      for (const p of pair) {
        const previous = p.group.position.clone();
        stepTrip(p, 1 / 30, .42);
        expect(p.group.position.distanceTo(previous)).toBeLessThan(.0141);
      }
    }
    expect(pair.every(p => p.trip?.settled)).toBe(true);
  }
  walk();
  pair.forEach((p, i) => {
    expect(p.group.position.equals(roots[i].position)).toBe(true);
    p.group.position.z += .2;
    p.trip!.trail.pop();
    goBack(p);
  });
  walk();
  pair.forEach((p, i) => expect(p.group.position.equals(old[i])).toBe(true));
});
