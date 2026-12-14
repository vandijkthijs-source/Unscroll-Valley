import { Detail, SHADOW_LAYER, TreeModels, detailAt } from './treeDetail';
import * as THREE from 'three';
import { hexToPoint } from '../core/hex';
import type { Placed } from '../core/map';

export const SUN_OFFSET = new THREE.Vector3(-1.9, 8, 6.6);

// De statische natuur-GLB's hebben effen kleuren en dezelfde matte afwerking.
// Bak lokale transformaties en kleur in de geometrie, zonder de animatiebron te wijzigen.
export function forestGeometry(scene: THREE.Group) {
  scene.updateMatrixWorld(true);
  const meshes: ColoredMesh[] = [];
  scene.traverse(node => { if ((node as THREE.Mesh).isMesh) meshes.push(node as ColoredMesh); });
  return coloredGeometry(meshes);
}

export type ColoredMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

export function coloredGeometry(meshes: ColoredMesh[], inverse?: THREE.Matrix4) {
  let vertices = 0, indexCount = 0;
  for (const { geometry: g } of meshes) {
    vertices += g.attributes.position.count;
    indexCount += g.index?.count ?? g.attributes.position.count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const indices = vertices <= 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  let offset = 0, cursor = 0;
  const v = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  for (const mesh of meshes) {
    if (inverse) matrix.multiplyMatrices(inverse, mesh.matrixWorld);
    else matrix.copy(mesh.matrixWorld);
    const g = mesh.geometry;
    const rgb = mesh.material.color;
    const normals = new THREE.Matrix3().getNormalMatrix(matrix);
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(matrix);
      v.toArray(position, (offset + i) * 3);
      v.fromBufferAttribute(g.attributes.normal, i).applyNormalMatrix(normals);
      v.toArray(normal, (offset + i) * 3);
      rgb.toArray(color, (offset + i) * 3);
    }
    for (let i = 0; i < (g.index?.count ?? g.attributes.position.count); i++) {
      indices[cursor++] = offset + (g.index ? g.index.getX(i) : i);
    }
    offset += g.attributes.position.count;
  }
  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(position, 3));
  result.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  result.setAttribute('color', new THREE.BufferAttribute(color, 3));
  result.setIndex(new THREE.BufferAttribute(indices, 1));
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
