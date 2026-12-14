import * as THREE from 'three';

// De orthografische camera gebruikt schermpixels per hex. Een kleine marge voorkomt
// dat het model én de schaduwkaart tijdens het knijpen steeds heen en weer wisselen.
export type Detail = 'near' | 'middle' | 'far';
export function detailAt(zoom: number, previous?: Detail): Detail {
  if (zoom >= (previous === 'near' ? 88 : 100)) return 'near';
  if (zoom <= (previous === 'far' ? 44 : 38)) return 'far';
  return 'middle';
}

export const SHADOW_LAYER = 1;
export const shadowSize = { near: 1280, middle: 1024, far: 768 };
const shadowRate = { near: 20, middle: 12, far: 8 };

// De kaart ligt vast in wereldruimte. Kleine camerabewegingen veranderen de zon niet.
export function shadowSchedule() {
  let elapsed = 0, x = 0, y = 0, radius = 0;
  let previous: Detail | undefined;
  return (dt: number, level: Detail, u: number, v: number, half: number) => {
    elapsed += dt;
    const jump = previous !== level || Math.abs(half - radius) > radius * .1 ||
      Math.hypot(u - x, v - y) > radius * .1;
    const interval = 1 / shadowRate[level];
    if (!jump && elapsed < interval - .00001) return false;
    elapsed = jump ? 0 : Math.max(0, Math.min(dt, elapsed - interval, interval / 2));
    previous = level;
    x = u;
    y = v;
    radius = half;
    return true;
  };
}

export type TreeModels = Record<Detail, THREE.BufferGeometry>;

export function treeModels(scene: THREE.Group): TreeModels {
  function geometry(name: Detail) {
    const node = scene.getObjectByName(name) as THREE.Mesh;
    if (!node?.isMesh || !node.geometry.attributes.color) throw new Error('Boommodel mist ' + name);
    if (!node.geometry.boundingSphere) node.geometry.computeBoundingSphere();
    return node.geometry;
  }
  return { near: geometry('near'), middle: geometry('middle'), far: geometry('far') };
}
