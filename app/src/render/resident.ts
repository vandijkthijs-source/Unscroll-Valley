import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';

const clothing: Record<string, number> = {
  Jas: 0xb64042, Boord: 0x702d40, Halsdoek: 0xffca62, Broek: 0x344354,
};
const blond = 0xe9b451;
const blue = 0x1961ae;
const variants = new WeakMap<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
const trimmed = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

// In Teun.glb delen de klep en de petband materiaal met broek en ogen.
// Filter uitsluitend die driehoeken in de ruststand. De mond zit bij het haar.
function withoutCap(source: THREE.BufferGeometry, part: string) {
  const cached = trimmed.get(source);
  if (cached) return cached;
  const geometry = source.clone();
  const index = source.getIndex()!;
  const p = source.getAttribute('position');
  const keep: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    const y = p.getY(a);
    if (part === 'Haar' ? y > 0.248 || p.getZ(a) < 0.04 : y > 0.28) continue;
    keep.push(a, b, c);
  }
  geometry.setIndex(keep);
  trimmed.set(source, geometry);
  return geometry;
}

const matte = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true });
function hairstyle(long: boolean) {
  const pieces: THREE.BufferGeometry[] = [];
  // Afmetingen in duizendsten van een eenheid, lokaal ten opzichte van Hoofd.
  function lock(x: number, y: number, z: number, w: number, h: number, d: number,
    tilt: number, color: number, yaw = 0) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    g.scale(w, h, d).rotateX(tilt).rotateY(yaw).translate(x, y, z).scale(0.001, 0.001, 0.001);
    const rgb = new THREE.Color(color);
    const data = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3);
    for (let i = 0; i < data.count; i++) data.setXYZ(i, rgb.r, rgb.g, rgb.b);
    g.setAttribute('color', data);
    pieces.push(g);
  }
  lock(0, 46, -5, 40, 22, 39, 0.18, blond);
  lock(0, 30, -27, 38, 30, 17, -0.3, 0xcd913c);
  for (const side of [-1, 1]) {
    lock(side * 33, 34, -6, 8, 17, 26, -0.45, 0xdca040, side * 0.15);
    // Lichtpunt op de blauwe ogen.
    lock(side * 13 - 0.7, 23.5, 34.7, 0.9, 1.1, 0.8, 0, 0xddefff);
    if (long) {
      lock(side * 17, 52, -2, 20, 15, 41, -0.18, 0xf2c35d, -side * 0.22);
      lock(side * 22, 1, -35, 16, 54, 15, 0.19, blond, -side * 0.14);
    }
  }
  if (long) {
    lock(0, -4, -39, 24, 59, 15, 0.17, 0xe3aa49);
  } else {
    lock(-7, 57, 2, 26, 15, 36, -0.23, 0xf5c866, 0.28);
    lock(19, 53, -1, 15, 14, 34, -0.23, blond, -0.12);
  }
  return mergeGeometries(pieces)!;
}
const shortHair = hairstyle(false);
const longHair = hairstyle(true);

export function resident(source: THREE.Object3D, female: boolean) {
  const model = clone(source);
  model.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    node.castShadow = true;
    const material = node.material as THREE.MeshStandardMaterial;
    const part = material.name.split(' • ')[1];
    if (part === 'Pet') node.visible = false;
    if (['Broek', 'Inkt', 'Haar'].includes(part)) node.geometry = withoutCap(node.geometry, part);
    const color = part === 'Inkt' ? blue : female ? clothing[part] : undefined;
    if (color === undefined) return;
    let tinted = variants.get(material);
    if (!tinted) {
      tinted = material.clone();
      tinted.color.setHex(color);
      variants.set(material, tinted);
    }
    node.material = tinted;
  });
  const hair = new THREE.Mesh(female ? longHair : shortHair, matte);
  hair.name = female ? 'Lang blond haar' : 'Kort blond haar';
  hair.castShadow = true;
  model.getObjectByName('Hoofd')?.add(hair);
  return model;
}

// Aanroepen na de zit- of rustpose. De luisteraar reageert met een korte knik.
export function converse(model: THREE.Object3D, time: number, second: boolean) {
  const phase = (time + (second ? 3.2 : 0)) % 6.4;
  const pulse = (t: number, length: number) => t > 0 && t < length ? Math.sin(Math.PI * t / length) ** 2 : 0;
  const speaking = pulse(phase, 2.85);
  const nod = pulse(phase - 4.65, 0.62) + 0.65 * pulse(phase - 5.2, 0.48);
  const hand = speaking * (0.8 + 0.2 * Math.sin(phase * 9));
  const head = model.getObjectByName('Hoofd');
  head?.rotateX(0.18 * nod + 0.08 * speaking * Math.sin(phase * 10));
  head?.rotateY((second ? -1 : 1) * 0.18 * speaking);
  const side = second ? 'R' : 'L';
  model.getObjectByName('Bovenarm' + side)?.rotateX(-0.49 * hand);
  model.getObjectByName('Onderarm' + side)?.rotateX(-0.83 * hand);
  model.getObjectByName('Hand' + side)?.rotateZ(hand * 0.35);
}
