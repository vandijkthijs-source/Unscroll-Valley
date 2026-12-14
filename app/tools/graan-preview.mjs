// Vanuit app/: node tools/graan-preview.mjs [--kraam]. Importeer beide GLB's op 24 fps.
const delivery = process.argv.includes('--kraam');
import { readFileSync, writeFileSync } from 'node:fs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import * as T from 'three';
import ts from 'typescript';

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
async function moduleFor(name) {
  const source = readFileSync('src/render/' + name + '.ts', 'utf8');
  // Alleen de pose en de modellen zijn nodig voor de film, geen kaart of routering.
  const js = ts.transpile(source, { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext })
    .replace(/^import .* from ['"]\.\..*$/gm, '')
    .replace(/^import .* from ['"]\.\/.*$/gm, '')
    .replace(/from ['"](three[^'"]*)['"]/g, (_, path) => 'from ' + JSON.stringify(import.meta.resolve(path)));
  return import('data:text/javascript,' + encodeURIComponent(js));
}
const { resident } = await moduleFor('resident');
const { sittingPose } = await moduleFor('sitting');
const { farmTools, grainSlot } = await moduleFor('grain');
const source = await new GLTFLoader().parseAsync(Uint8Array.from(readFileSync('assets/models/teun.glb')).buffer, '');
for (const second of [false,true]) {
  const group = new T.Group();
  group.name = second ? 'Boerin' : 'Boer';
  const person = resident(source.scene, second);
  const rest = sittingPose(person);
  const tools = farmTools(person, second);
  group.add(person, tools.rig);
  const mixer = new T.AnimationMixer(person);
  const walk = mixer.clipAction(source.animations[0]);
  const tracks = [], times = [];
  function record(node, prop) {
    const values = [];
    tracks.push({node, prop, values});
  }
  person.traverse(o => {
    if (o.isBone) {
      record(o,'quaternion');
      record(o,'position');
    }
  });
  const scene = new T.Scene();
  scene.add(group);
  record(group,'position');
  record(group,'quaternion');
  for (const [i,o] of tools.rig.children.entries()) {
    o.name = i ? 'Korrel'+i : 'Schoof';
    record(o,'position');
    record(o,'scale');
    if (!i) record(o,'quaternion');
  }
  const sign = second ? 1 : -1;
  const targets = delivery ? [grainSlot(0), grainSlot(1)] : undefined;
  for (let frame=0; frame<=24*(delivery ? 5 : 22); frame++) {
    const time = frame/24;
    const t = time-2;
    times.push(time);
    const dist = .53 + Math.max(-t,t-18.5,0)*.42;
    group.position.set(sign*.125,.006,dist);
    group.rotation.y = Math.PI + sign*.22 + Math.PI*T.MathUtils.smoothstep(t,18,18.5);
    if (delivery) {
      group.position.set(second ? .107 : -.081, .006, .328 + Math.max(-t,0)*.42);
      group.rotation.y = Math.PI + sign*.32*T.MathUtils.smoothstep(t,-.3,0);
    }
    if (t < 0 || t >= 18.5) {
      walk.play();
      mixer.update(1/24);
    } else {
      walk.stop();
      rest(0,.058);
    }
    group.updateMatrixWorld(true);
    tools.pose(delivery ? {time:18, carrying:true, unload:Math.max(0,t), targets}
      : { time:Math.max(0,t), carrying:t>=18, unload:0 });
    for (const {node,prop,values} of tracks) {
      if (prop === 'scale' && !node.visible) values.push(.0001,.0001,.0001);
      else values.push(...node[prop].toArray());
    }
  }
  tools.rig.children.forEach(o=>{o.visible=true;});
  const clip = new T.AnimationClip(delivery ? 'Graan afleveren' : 'Zaaien en oogsten',-1,tracks.map(({node,prop,values})=>{
    const Track = prop === 'quaternion' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack;
    return new Track(node.uuid+'.'+prop,times,values).optimize();
  }));
  const result = await new GLTFExporter().parseAsync(scene,{binary:true,animations:[clip],onlyVisible:false});
  writeFileSync('/tmp/'+(delivery ? 'Kraam' : '')+group.name+'.glb',new Uint8Array(result));
}
