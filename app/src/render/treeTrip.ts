import * as THREE from 'three';
import { Hex } from '../core/hex';
import { StadMap } from '../core/map';
import { workRoutes } from '../core/workRoute';
import { assignRoutes, Participant, standingOn } from './orders';

export type TreeTrip = {
  site: Hex;
  roots?: THREE.Object3D[];
  phase: 'waiting' | 'walking' | 'playing' | 'alone';
};

export function setTreePhase(tree: TreeTrip, phase: TreeTrip['phase']) {
  tree.phase = phase;
}

export function prepareCrew(tree: TreeTrip, scene: THREE.Object3D) {
  scene.visible = false;
  tree.roots = crewRoots(scene);
}

export function showCrew(tree: TreeTrip, scene: THREE.Object3D) {
  scene.visible = tree.phase === 'playing';
  return scene.visible || tree.phase === 'alone';
}

// De GLB bevat Teun en de bewoner met lang haar in omgekeerde volgorde.
export function crewRoots(scene: THREE.Object3D) {
  const roots: THREE.Object3D[] = [];
  scene.traverse(o => {
    if (o.name.startsWith('Root')) {
      if (o.parent?.parent?.name.startsWith('Teun')) roots.unshift(o);
      else roots.push(o);
    }
  });
  return roots;
}

const forward = new THREE.Vector3();
export function crewYaw(root: THREE.Object3D) {
  root.getWorldDirection(forward);
  return Math.atan2(forward.x, forward.z);
}

export function approachTree(map: StadMap, pair: [Participant, Participant], tree: TreeTrip) {
  const roots = tree.roots;
  if (!roots) return;
  const routes = workRoutes(map, pair.map(standingOn), tree.site);
  if (!routes || roots.length !== 2) {
    tree.phase = 'alone';
    return;
  }
  assignRoutes(map, pair, routes, tree.site);
  pair.forEach((p, i) => {
    const trip = p.trip!;
    const feet = roots[i].getWorldPosition(new THREE.Vector3());
    trip.points.push(feet);
    trip.goal = { feet, yaw: crewYaw(roots[i]), height: 0 };
  });
  tree.phase = 'walking';
}
