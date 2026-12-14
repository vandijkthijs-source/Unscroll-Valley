// Na de Blender-export: kleine spelmodellen zonder groeivormen. De bron-GLB's blijven intact.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';


globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};

const loader = new GLTFLoader();
const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: T.DoubleSide });
const folder = new URL('../assets/trees/', import.meta.url);
mkdirSync(folder, { recursive: true });

function collect(scene) {
  const trunk = [], crown = [];
  scene.updateMatrixWorld(true);
  scene.traverse(m => {
    if (!m.isMesh) return;
    const target = m.material.name.includes('Tak') ? trunk : crown;
    const g = m.geometry;
    const points = [];
    for (let i = 0; i < g.index.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(g.attributes.position, g.index.getX(i));
      points.push(p.applyMatrix4(m.matrixWorld));
      if (points.length === 3) {
        const tri = new T.Triangle(...points);
        target.push({ points: points.splice(0), rgb: m.material.color, center: tri.getMidpoint(new T.Vector3()),
          normal: tri.getNormal(new T.Vector3()) });
      }
    }
  });
  assert.ok(trunk.length && crown.length);
  return { trunk, crown };
}

// Houd de zeven afzonderlijke kroonvolumes herkenbaar. Materiaalgrenzen
// splitsen in de GLB de punten die in Blender bij elkaar horen.
function clusters(faces) {
  const regions = [];
  for (const face of faces) {
    const keys = face.points.map(p => p.toArray().map(x => Math.round(x * 1e5)).join(','));
    const region = { keys: new Set(keys), points: [...face.points] };
    for (let i = regions.length - 1; i >= 0; i--) {
      if (!keys.some(k => regions[i].keys.has(k))) continue;
      for (const k of regions[i].keys) region.keys.add(k);
      region.points.push(...regions[i].points);
      regions.splice(i, 1);
    }
    regions.push(region);
  }
  return regions.map(r => new T.Box3().setFromPoints(r.points));
}

function shaded(geometry, faces) {
  const attr = geometry.attributes.position;
  const out = [];
  for (let i = 0; i < attr.count; i += 3) {
    const points = [0,1,2].map(j => new T.Vector3().fromBufferAttribute(attr, i+j));
    const tri = new T.Triangle(...points);
    const center = tri.getMidpoint(new T.Vector3()), normal = tri.getNormal(new T.Vector3());
    // Neem de kleur van het dichtstbijzijnde gelijkgerichte vlak.
    let best = Infinity, rgb;
    for (const face of faces) {
      const score = face.center.distanceToSquared(center) + .002 * (1 - normal.dot(face.normal));
      if (score < best) { best = score; rgb = face.rgb; }
    }
    out.push({ points, normal, rgb });
  }
  return out;
}

function levels(trunk, crown) {
  const crownPoints = crown.flatMap(f => f.points);
  const canopy = new T.Box3().setFromPoints(crownPoints);
  const wood = new T.Box3().setFromPoints(trunk.flatMap(f => f.points));
  const height = canopy.getCenter(new T.Vector3()).y;
  const radius = wood.getSize(new T.Vector3()).y * .066;
  const stem = sides => shaded(new T.CylinderGeometry(radius * .58, radius, height, sides, 1, true)
    .translate(0, height / 2, 0).toNonIndexed(), trunk);
  const middle = stem(7);
  for (const box of clusters(crown)) {
    const size = box.getSize(new T.Vector3()).multiplyScalar(.57);
    const center = box.getCenter(new T.Vector3());
    middle.push(...shaded(new T.IcosahedronGeometry(1).rotateY(center.x * 5)
      .scale(size.x, size.y, size.z).translate(...center.toArray()), crown));
  }
  // Lage wortels en de aanzet van de takken blijven op de middelste stand zichtbaar.
  for (const box of clusters(trunk)) {
    const tip = box.getCenter(new T.Vector3());
    if (Math.hypot(tip.x, tip.z) < radius * .55) continue;
    const root = tip.y < height * .32;
    const start = new T.Vector3(0, root ? height * .23 : tip.y * .57, 0);
    tip.multiplyScalar(root ? 2 : 1.65);
    tip.y = root ? 0 : box.max.y;
    const delta = tip.clone().sub(start);
    const twig = new T.ConeGeometry(radius * (root ? .68 : .53), delta.length(), 5, 1, true);
    twig.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0), delta.normalize()));
    twig.translate(...start.lerp(tip,.5).toArray());
    middle.push(...shaded(twig.toNonIndexed(), trunk));
  }
  // Op afstand volstaat een gesloten omtrek uit de uiterste punten van de echte kroon.
  const support = new Map();
  for (let i=0; i<30; i++) {
    const dir = new T.Vector3().setFromSphericalCoords(1, Math.acos(1-2*i/29), i*2.39996323);
    const extreme = crownPoints.reduce((a,b) => a.dot(dir) > b.dot(dir) ? a : b);
    support.set(extreme.toArray().join(','), extreme);
  }
  const far = [...stem(5), ...shaded(new ConvexGeometry([...support.values()]), crown)];
  return { middle, far };
}

function model(name, faces) {
  const g = new T.BufferGeometry();
  const coords = [], normals = [], colors = [], indices = [];
  for (const {points, normal, rgb} of faces) for (const p of points) {
    indices.push(indices.length);
    coords.push(...p.toArray());
    normals.push(...normal.toArray());
    colors.push(...rgb.toArray().map(c => Math.round(c * 65535)));
  }
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  g.setAttribute('color', new T.Uint16BufferAttribute(colors, 3, true));
  g.setIndex(indices);
  const mesh = new T.Mesh(g, material);
  mesh.name = name;
  return mesh;
}

for (const name of ['zomereik','els','linde','jonge_eik','jonge_linde']) {
  const src = readFileSync(new URL('../assets/models/' + name + '.glb', import.meta.url));
  const {scene} = await loader.parseAsync(Uint8Array.from(src).buffer, '');
  const {trunk,crown} = collect(scene);
  const {middle, far} = levels(trunk, crown);
  const models = [
    model('near', [...trunk,...crown]),
    model('middle', middle),
    model('far', far),
  ];
  const binary = await new GLTFExporter().parseAsync(models, {binary:true});
  const loaded = await loader.parseAsync(binary, '');
  const counts = loaded.scene.children.map(m => m.geometry.index.count / 3);
  console.log(name, src.length, '→', binary.byteLength, counts);
  assert.equal(counts[0], trunk.length + crown.length);
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2] && counts[2] > 0);
  assert.ok(binary.byteLength < src.length);
  writeFileSync(new URL(name + '.glb', folder), new Uint8Array(binary));
}
