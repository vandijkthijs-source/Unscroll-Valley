import * as THREE from 'three';
import type { Placed } from '../core/map';

// In vooraanzicht, na de vaste GLB-draaiing. De bakkerij heeft een zijdeur.
export const entrances = {
  sprokkelhut: { x: -0.110, z: 0.295, half: 0.108, top: 0.37 },
  huis_trapgevel: { x: 0.004, z: 0.303, half: 0.080, top: 0.384 },
  bakkerij: { x: -0.174, z: 0.302, half: 0.080, top: 0.384 },
  molen: { x: 0, z: 0.2516, half: 0.0874, top: 0.38624 },
};
type Entrance = typeof entrances.huis_trapgevel;
export function entrance(type: string): Entrance | undefined {
  return entrances[type as keyof typeof entrances];
}

const angle = 2 * Math.PI / 3;
const front = new THREE.Matrix4().makeRotationY(-angle);
const cache = new WeakMap<THREE.Object3D, THREE.Group>();
const requests = new WeakMap<Placed, Set<number>>();
export function holdDoor(item: Placed, walker: number, open: boolean) {
  let users = requests.get(item);
  if (!users) requests.set(item, users = new Set());
  if (open) users.add(walker);
  else users.delete(walker);
}
export function doorOpen(item: Placed) {
  return !!requests.get(item)?.size;
}

type Point = THREE.Vector3;
// Knip een geveldriehoek langs de kozijnranden. Alleen het binnenste stuk vervalt.
function cut(triangle: Point[], e: Entrance, output: number[]) {
  let polygon = triangle;
  const planes: ['x' | 'y' | 'z', number, number][] = [
    ['x', e.x - e.half, 1], ['x', e.x + e.half, -1],
    ['y', 0.032, 1], ['y', e.top, -1], ['z', e.z - 0.15, 1],
  ];
  for (const [axis, limit, sign] of planes) {
    const inside: Point[] = [], outside: Point[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      const da = (a[axis] - limit) * sign, db = (b[axis] - limit) * sign;
      (da >= 0 ? inside : outside).push(a);
      if ((da >= 0) !== (db >= 0)) {
        const p = a.clone().lerp(b, da / (da - db));
        inside.push(p);
        outside.push(p);
      }
    }
    for (let i = 2; i < outside.length; i++) {
      for (const p of [outside[0], outside[i - 1], outside[i]]) output.push(p.x, p.y, p.z);
    }
    polygon = inside;
    if (!polygon.length) return;
  }
}

// Splits eenmalig per GLB. De originele panelen, ruit en klink bewegen samen.
export function houseWithDoor(src: THREE.Object3D, e: Entrance) {
  const saved = cache.get(src);
  if (saved) return saved.clone(true);
  src.updateMatrixWorld(true);
  // Gebruik de originele deur en spil waar aanwezig. Knip ook dan de achterwand open.
  const sourceHinge = src.getObjectByName('Deurscharnier');
  const doorParts = new Set<THREE.Object3D>();
  sourceHinge?.traverse(part => doorParts.add(part));
  const house = new THREE.Group(), hinge = new THREE.Group();
  house.rotation.y = angle;
  hinge.name = 'Deurscharnier';
  hinge.position.set(e.x - e.half, 0, e.z);
  if (sourceHinge) hinge.position.setFromMatrixPosition(sourceHinge.matrixWorld).applyMatrix4(front);
  house.add(hinge);
  src.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const g = node.geometry as THREE.BufferGeometry;
    const p = g.getAttribute('position'), index = g.index;
    const transform = front.clone().multiply(node.matrixWorld);
    const fixed: number[] = [], leaf: number[] = [];
    for (let i = 0; i < (index?.count ?? p.count); i += 3) {
      const tri = [i, i + 1, i + 2].map(k =>
        new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(k) : k).applyMatrix4(transform));
      if (sourceHinge ? doorParts.has(node) : tri.every(v => Math.abs(v.x - e.x) < e.half + 0.001 && v.y < e.top + 0.001 &&
        v.z > e.z - 0.027) && !node.material.name.startsWith('V2 Daksteen2')) {
        for (const v of tri) leaf.push(v.x - hinge.position.x, v.y - hinge.position.y, v.z - hinge.position.z);
      } else if (tri.some(v => v.z > e.z - 0.15) && tri.some(v => v.y < e.top) &&
        tri.some(v => v.x > e.x - e.half) && tri.some(v => v.x < e.x + e.half)) {
        cut(tri, e, fixed);
      } else {
        for (const v of tri) fixed.push(v.x, v.y, v.z);
      }
    }
    function add(parent: THREE.Group, positions: number[], material: THREE.Material) {
      if (!positions.length) return;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
    }
    add(house, fixed, node.material);
    add(hinge, leaf, node.material);
  });
  const dark = new THREE.MeshStandardMaterial({ color: 0x39271f, side: THREE.BackSide });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(2 * e.half, e.top - 0.032, 0.24), dark);
  hall.position.set(e.x, (e.top + 0.032) / 2, e.z - 0.121);
  house.add(hall);
  cache.set(src, house);
  return house.clone(true);
}

export const VISIT_TIME = 4.8;

// Twee passages met daartussen een gesloten deur. Afstanden langs de gevelnormaal.
export function passage(t: number, entry: Entrance) {
  const edge = Math.min(t, VISIT_TIME - t);
  const inward = THREE.MathUtils.clamp((edge - 0.24) / 0.96, 0, 1);
  const step = THREE.MathUtils.smoothstep(inward, 0, 0.46);
  return {
    open: edge < 1.24,
    visible: edge < 1.2,
    moving: inward > 0 && inward < 1,
    distance: THREE.MathUtils.lerp(0.54, entry.z - 0.15, inward),
    height: 0.006 + 0.027 * step,
    exiting: t > VISIT_TIME / 2,
  };
}
