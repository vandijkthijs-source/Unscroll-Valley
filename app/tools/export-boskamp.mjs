// Uitvoeren vanuit app/. Exporteert de startkaart zonder vuur voor combinatie met kampvuur v04.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const require = createRequire(import.meta.url);
require.extensions['.ts'] = (module, path) => module._compile(ts.transpile(readFileSync(path, 'utf8'),
  { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ESNext }), path);
require.extensions['.glb'] = mod => { mod.exports = 0; };
async function renderModule(name) {
  const js = ts.transpile(readFileSync('src/render/' + name + '.ts', 'utf8'),
    { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext })
    .replace(/from ['"](three[^'"]*)['"]/g, (_, path) => 'from ' + JSON.stringify(import.meta.resolve(path)));
  return import('data:text/javascript,' + encodeURIComponent(js));
}
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const { forestCamp } = require('../src/core/starter.ts');
const { hexToPoint } = require('../src/core/hex.ts');
const { buildTerrain } = require('../src/render/terrainGeometry.ts');
const { campSeats } = require('../src/render/orders.ts');
const { resident, converse } = await renderModule('resident');
const { sittingPose } = await renderModule('sitting');
const map = forestCamp();
const scene = new T.Scene();
const terrain = buildTerrain(map);
for (const [name, data] of Object.entries(terrain)) {
  const geometry = new T.BufferGeometry();
  for (const key of ['position','normal','color']) geometry.setAttribute(key, new T.Float32BufferAttribute(data[key],3));
  const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({vertexColors:true, roughness:name==='water'?0.45:0.94}));
  mesh.name = name === 'land' ? 'Boskamp • Grond en oevers' : 'Boskamp • Rivier';
  scene.add(mesh);
}
const models = new Map();
async function load(name) {
  if (!models.has(name)) {
    const file = Uint8Array.from(readFileSync('assets/models/'+name+'.glb'));
    models.set(name, (await new GLTFLoader().parseAsync(file.buffer,'')).scene);
  }
  return models.get(name);
}
const tracks = [];
for (const item of map.items.values()) {
  if (item.type !== 'kampvuur') {
    const tree = (await load(item.type)).clone();
    tree.name = item.type + ' ' + item.anchor.q + ',' + item.anchor.r;
    const {u,v} = hexToPoint(item.anchor);
    tree.position.set(u,0,-v);
    tree.rotation.y = Math.PI * item.rotation / 3;
    scene.add(tree);
    continue;
  }
  for (const [i, seat] of campSeats(item.anchor,item.rotation).entries()) {
    const model = resident(await load('teun'), i === 1);
    model.name = i ? 'Bewoner L' : 'Bewoner K';
    model.position.copy(seat.feet);
    model.rotation.y = seat.yaw;
    const pose = sittingPose(model);
    const bones = [];
    model.traverse(o => { if (o.isBone) bones.push({o, values:[]}); });
    const times = [];
    for (let frame=0; frame<=120; frame+=3) {
      const t = frame*6.4/120;
      times.push(frame/20);
      pose(2.5+0.9*Math.sin(2*Math.PI*frame/120+i*2),seat.height);
      converse(model,t,i===1);
      for (const b of bones) b.values.push(...b.o.quaternion.toArray());
    }
    for (const b of bones) {
      b.o.name = 'P'+i+'_'+b.o.name;
      tracks.push(new T.QuaternionKeyframeTrack(b.o.name+'.quaternion',times,b.values));
    }
    scene.add(model);
  }
}
scene.updateMatrixWorld(true);
const glb = await new GLTFExporter().parseAsync(scene, {
  binary:true, animations:[new T.AnimationClip('Bij het vuur',6,tracks)],
});
writeFileSync('../tests/boskamp/Kaart_v01.glb', new Uint8Array(glb));
console.log(map.cells.size, map.items.size, glb.byteLength);
