import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const cache = new WeakMap<THREE.Group, THREE.Group>();

// De kolen, stenen en stammen bewegen nooit. Alleen de afzonderlijke vlammen
// hebben een eigen draaipunt en moeten onafhankelijk blijven animeren.
export function campfireModel(source: THREE.Group): THREE.Group {
  const cached = cache.get(source);
  if (cached) return cached;
  const result = new THREE.Group();
  const parts = new Map<THREE.Material, THREE.Mesh[]>();
  source.updateMatrixWorld(true);
  let unsupported = false;
  for (const child of source.children) {
    if (child.name.includes('Vlam')) {
      result.add(child.clone(true));
      continue;
    }
    child.traverse(node => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (Array.isArray(mesh.material)) {
        unsupported = true;
        return;
      }
      const group = parts.get(mesh.material);
      if (group) group.push(mesh);
      else parts.set(mesh.material, [mesh]);
    });
  }
  if (unsupported) return source;
  for (const [material, meshes] of parts) {
    const geometry = mergeGeometries(meshes.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld)));
    if (!geometry) return source;
    const merged = new THREE.Mesh(geometry, material);
    merged.castShadow = meshes[0].castShadow;
    merged.receiveShadow = meshes[0].receiveShadow;
    result.add(merged);
  }
  cache.set(source, result);
  return result;
}
