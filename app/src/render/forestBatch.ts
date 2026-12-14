import { Detail, SHADOW_LAYER, TreeModels, detailAt } from './treeDetail';
import * as THREE from 'three';
import { hexToPoint } from '../core/hex';
import type { Placed } from '../core/map';

export const SUN_OFFSET = new THREE.Vector3(-1.9, 8, 6.6);

// De statische natuur-GLB's hebben effen kleuren en dezelfde matte afwerking.
// Bak lokale transformaties en kleur in de geometrie, zonder de animatiebron te wijzigen.
export function forestGeometry(scene: THREE.Group) {
  scene.updateMatrixWorld(true);
  const position: number[] = [], normal: number[] = [], color: number[] = [], indices: number[] = [];
  const v = new THREE.Vector3();
  scene.traverse(node => {
    const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (!mesh.isMesh) return;
    const g = mesh.geometry;
    const offset = position.length / 3;
    const rgb = mesh.material.color;
    const normals = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(mesh.matrixWorld);
      position.push(v.x, v.y, v.z);
      v.fromBufferAttribute(g.attributes.normal, i).applyNormalMatrix(normals);
      normal.push(v.x, v.y, v.z);
      color.push(rgb.r, rgb.g, rgb.b);
    }
    for (let i = 0; i < (g.index?.count ?? g.attributes.position.count); i++) {
      indices.push(offset + (g.index ? g.index.getX(i) : i));
    }
  });
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  result.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  result.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  result.setIndex(indices);
  result.computeBoundingSphere();
  return result;
}

export function forestBatch(geometry: THREE.BufferGeometry, material: THREE.Material, items: Placed[], scale: number, levels?: TreeModels) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  mesh.castShadow = !levels;
  mesh.receiveShadow = true;
  // De zon ziet een goedkopere kopie. Beide gebruiken dezelfde positiebuffer.
  const caster = levels ? new THREE.InstancedMesh(levels.middle, material, 0) : null;
  let detail: Detail | undefined;
  if (caster) {
    caster.layers.set(SHADOW_LAYER);
    caster.instanceMatrix = mesh.instanceMatrix;
    caster.castShadow = true;
    caster.frustumCulled = false;
  }
  // Per exemplaar testen, inclusief de ruimte waar zijn schaduw de grond raakt.
  mesh.frustumCulled = false;
  const places = items.map(item => {
    const { u, v } = hexToPoint(item.anchor);
    const matrix = new THREE.Matrix4().makeRotationY(item.rotation * Math.PI / 3)
      .scale(new THREE.Vector3(scale, scale, scale)).setPosition(u, 0, -v);
    const bounds = geometry.boundingSphere!.clone().applyMatrix4(matrix);
    const shadow = bounds.clone();
    shadow.center.addScaledVector(SUN_OFFSET, -bounds.center.y / SUN_OFFSET.y);
    shadow.radius *= SUN_OFFSET.length() / SUN_OFFSET.y;
    bounds.union(shadow);
    return { matrix, bounds };
  });
  const frustum = new THREE.Frustum();
  const projection = new THREE.Matrix4(), previous = new THREE.Matrix4();
  const slots = new Int32Array(items.length).fill(-1);
  function update(camera: THREE.Camera) {
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (previous.equals(projection)) return;
    previous.copy(projection);
    if (levels && caster) {
      detail = detailAt((camera as THREE.OrthographicCamera).zoom, detail);
      mesh.geometry = levels[detail];
      caster.geometry = detail === 'near' ? levels.middle : levels.far;
    }
    frustum.setFromProjectionMatrix(projection);
    let count = 0, dirty = false;
    for (let i = 0; i < places.length; i++) {
      const p = places[i];
      if (!frustum.intersectsSphere(p.bounds)) continue;
      if (slots[count] !== i) {
        slots[count] = i;
        mesh.setMatrixAt(count, p.matrix);
        dirty = true;
      }
      count++;
    }
    mesh.visible = count > 0;
    mesh.count = count;
    if (caster) {
      caster.visible = mesh.visible;
      caster.count = count;
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, caster, update };
}
