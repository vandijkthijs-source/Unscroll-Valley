// Uitvoeren vanuit app met node tools/bench-models.mjs.
// Vergelijk zichtbare onderdelen van dezelfde opstelling vóór en na bundelen, zonder GPU.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import ts from 'typescript';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

registerHooks({
  resolve(spec, ctx, next) {
    if (spec.startsWith('.') && ctx.parentURL?.endsWith('.ts')) spec += '.ts';
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (!url.endsWith('.ts')) return next(url, ctx);
    const code = readFileSync(new URL(url), 'utf8').replace(/require\('[^']+\.glb'\)/g, 'null');
    return { format: 'module', shortCircuit: true,
      source: ts.transpile(code, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext }) };
  },
});
const { staticModel, stockBatch, fieldEdges } = await import('../src/render/staticBatch.ts');
const { entrance, houseWithDoor } = await import('../src/render/doors.ts');
const { stockedGrain } = await import('../src/render/grain.ts');
const { stockedFish } = await import('../src/render/fishing.ts');
const { stockedBread } = await import('../src/render/baking.ts');
const { ITEMS } = await import('../src/core/catalog.ts');
const loader = new GLTFLoader();
const loaded = new Map();
async function load(name) {
  if (loaded.has(name)) return loaded.get(name);
  const bytes = readFileSync('assets/models/' + name + '.glb');
  const { scene } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  scene.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    o.material.metalness = 0;
    o.material.roughness = Math.max(.7, o.material.roughness);
  });
  loaded.set(name, scene);
  return scene;
}

function stats(root) {
  let draws = 0, triangles = 0, shadowDraws = 0, shadowTriangles = 0;
  const bounds = new T.Box3(), p = new T.Vector3(), transform = new T.Matrix4();
  const colors = new Map();
  root.updateMatrixWorld(true);
  root.traverseVisible(mesh => {
    if (!mesh.isMesh) return;

    const { geometry: g, material: m } = mesh;
    const { position, color } = g.attributes;
    const count = mesh.isInstancedMesh ? mesh.count : 1;
    const indices = g.index?.count ?? position.count;
    if (mesh.castShadow && (mesh.layers.isEnabled(0) || mesh.layers.isEnabled(1))) {
      shadowDraws++;
      shadowTriangles += count * indices / 3;
    }
    if (!mesh.layers.isEnabled(0)) return;
    draws++;
    triangles += count * indices / 3;
    for (let k = 0; k < count; k++) {
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(k, transform);
        transform.premultiply(mesh.matrixWorld);
      } else transform.copy(mesh.matrixWorld);
      for (let j = 0; j < position.count; j++) bounds.expandByPoint(p.fromBufferAttribute(position, j).applyMatrix4(transform));
    }
    const finish = [m.type, m.roughness, m.emissive.getHexString(), m.side, mesh.receiveShadow].join('/');
    const rgb = new T.Color();
    for (let j = 0; j < indices; j++) {
      if (m.vertexColors) rgb.fromBufferAttribute(color, g.index ? g.index.getX(j) : j).multiply(m.color);
      else rgb.copy(m.color);
      const key = finish + '/' + rgb.getHexString();
      colors.set(key, (colors.get(key) ?? 0) + count);
    }
  });
  return { draws, triangles, bounds, colors, shadowDraws, shadowTriangles };
}

const shadows = { before: 0, after: 0 };
const total = { before: 0, after: 0, triangles: 0 };
function compare(name, original, packed, include = true) {
  const a = stats(original), b = stats(packed);
  assert.equal(a.triangles, b.triangles, name);
  assert.deepEqual(a.colors, b.colors, name + ' kleuren en materialen');
  for (const key of ['min', 'max']) assert.ok(a.bounds[key].distanceTo(b.bounds[key]) < .00001, name + ' afmetingen');
  assert.ok(b.draws <= a.draws, name);
  assert.equal(a.shadowTriangles, b.shadowTriangles, name + ' schaduw');
  if (!include) return;
  shadows.before += a.shadowDraws;
  shadows.after += b.shadowDraws;
  total.before += a.draws;
  total.after += b.draws;
  total.triangles += b.triangles;
  console.log(name, a.draws, '→', b.draws, '·', b.triangles, 'driehoeken');
}

for (const type of ['voedsel', 'lindenhuisje', 'molen', 'molen_wieken', 'bakkerij']) {
  const src = await load(type);
  const entry = entrance(type);
  const a = entry ? houseWithDoor(src, entry) : src.clone();
  const b = staticModel(src, type);
  compare(type, a, b);
  if (entry || type === 'molen_wieken') {
    for (const o of [a, b]) {
      const pivot = entry ? o.getObjectByName('Deurscharnier') : o.children[0];
      pivot.rotateY(1.37);
    }
    compare(type + ' gedraaid', a, b, false);
    compare(type + ' tweede exemplaar', entry ? houseWithDoor(src, entry) : src, staticModel(src, type), false);
  }
}
for (const make of [stockedGrain, stockedBread, stockedFish]) {
  for (let count = 1; count <= 6; count++) compare(make.name, make(count), stockBatch(make, count), count === 6);
}
for (const {model} of ITEMS.graanakker.stages) {
  const src = await load(model);
  for (const mask of [60 | (1 << 10), 14, 49, 39]) {
    const a = src.clone(), b = staticModel(src,'graanakker',mask);
    fieldEdges(a, mask);
    compare(model, a, b, model === 'graan_rijp');
    if (model === 'graan_rijp') {
      for (const o of [a,b]) o.getObjectByName('Gewas_graan_rijp').scale.y = .17;
      compare('oogst', a, b, false);
    }
  }
}
console.log('Totaal', total);
console.log('Schaduwpassage', shadows);
assert.ok(shadows.after < 21, "minder schaduwopdrachten dan in fase 1");
assert.ok(total.after < total.before * .2);
for (const [type, def] of Object.entries(ITEMS)) {
  if (def.category === 'natuur' && !def.stages || ['graanakker','kampvuur'].includes(type)) continue;
  for (const { model } of def.stages ?? [def]) {
    const src = await load(model), entry = entrance(type);
    compare(model, entry ? houseWithDoor(src,entry) : src, staticModel(src,type), false);
  }
}
