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
export const shadowSize = { near: 1536, middle: 1280, far: 1024 };
export const shadowRate = { near: 30, middle: 20, far: 15 };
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
