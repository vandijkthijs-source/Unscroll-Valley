// Vergelijk de oude volledige kaart met de actuele tekenlijsten, zonder GPU of browser.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as T from 'three';

const require = createRequire(import.meta.url);
require.extensions['.ts'] = (module, path) => module._compile(ts.transpile(readFileSync(path, 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext }), path);
const { forestCamp } = require('../src/core/starter.ts');
const { placePath } = require('../src/core/map.ts');
const { ITEMS } = require('../src/core/catalog.ts');
const { CameraController } = require('../src/render/camera.ts');
const { forestGeometry, forestBatch } = require('../src/render/forestBatch.ts');
const { terrainParts, buildPart } = require('../src/render/terrainParts.ts');
const { buildTerrain } = require('../src/render/terrainGeometry.ts');
const map = forestCamp();
const camera = new CameraController();
camera.setSize(390, 700);
camera.openMap(map);
const groups = new Map();
for (const item of map.items.values()) {
  if (ITEMS[item.type].category !== 'natuur') continue;
  if (!groups.has(item.type)) groups.set(item.type, []);
  groups.get(item.type).push(item);
}
const batches = [];
let before = 0, calls = 0, instances = 0;
for (const [type, items] of groups) {
  const data = readFileSync('assets/models/' + ITEMS[type].model + '.glb');
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '');
  const geometry = forestGeometry(scene);
  let faces = 0;
  scene.traverse(m => {
    if (!m.isMesh) return;
    calls++;
    faces += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
  });
  assert.equal(geometry.index.count, faces * 3);
  assert.ok(Number.isFinite(geometry.boundingSphere.radius));
  before += faces * items.length;
  instances += items.length;
  batches.push(forestBatch(geometry, new T.MeshStandardMaterial(), items, ITEMS[type].scale ?? 1));
}
function measure(view) {
  let triangles = 0, visible = 0, draws = 0;
  for (const batch of batches) {
    batch.update(camera.camera);
    const {mesh} = batch;
    if (mesh.visible) draws++;
    visible += mesh.count;
    triangles += mesh.count * mesh.geometry.index.count / 3;
  }
  console.log(view, { visible, triangles, draws });
}
console.log('Hele bos vóór', { instances, triangles: before, draws: calls });
measure('Opening 390x700');
camera.setSize(1440, 900);
camera.openMap(map);
measure('Opening 1440x900');
camera.fit(map);
measure('Overzicht 1440x900');
const change = placePath(map, { q: 1, r: 0 });
assert.ok(change.ok);
const old = new Map(terrainParts(map).map(p => [p.key, p.signature]));
function changed() {
  return terrainParts(change.map).filter(p => old.get(p.key) !== p.signature);
}
function median(fn) {
  const durations = [];
  for (let i=0; i<10; i++) {
    const start = performance.now();
    fn();
    if (i >= 3) durations.push(performance.now()-start);
  }
  return +durations.sort((a,b) => a-b)[3].toFixed(2);
}
console.log('Eén pad, grondopbouw', { voor: map.cells.size, na: changed().reduce((n,p) => n+p.cells.length,0),
  voorMs: median(() => buildTerrain(change.map)), naMs: median(() => changed().map(p => buildPart(change.map,p))) });

const { campfireModel } = require('../src/render/campfire.ts');
function details(root) {
  let triangles = 0, draws = 0, flames = 0;
  root.traverse(m => {
    if (m.name.includes('Vlam')) flames++;
    if (!m.isMesh) return;
    draws++;
    triangles += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
  });
  return { triangles, draws, flames };
}
for (const name of ['kampvuur', 'kampvuur_laag', 'kampvuur_smeulend']) {
  const data = readFileSync('assets/models/' + name + '.glb');
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '');
  const original = details(scene), merged = details(campfireModel(scene));
  assert.equal(merged.triangles, original.triangles);
  assert.equal(merged.flames, original.flames);
  assert.ok(merged.draws < original.draws);
  console.log(name, original.draws, '→', merged.draws);
}
