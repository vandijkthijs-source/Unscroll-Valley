// Vergelijk de animaties van aanplant en houtkap met de oorspronkelijke spelbomen.
import { readFileSync } from 'node:fs';
import { strict as assert } from 'node:assert';
import { AnimationMixer, Box3, LoopOnce, Vector3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

async function load(name) {
  const file = readFileSync(new URL('../assets/models/' + name + '.glb', import.meta.url));
  const { scene, animations } = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '');
  const mixer = new AnimationMixer(scene);
  for (const clip of animations) {
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = true;
    action.setLoop(LoopOnce, 1).play();
  }
  return time => {
    if (time < mixer.time) throw new Error("De controle volgt de afspeelrichting");
    mixer.update(time - mixer.time);
    scene.updateMatrixWorld(true);
    return scene;
  };
}
const bounds = obj => new Box3().setFromObject(obj, true);
for (const name of ['zomereik', 'els', 'linde', 'jonge_eik', 'jonge_linde']) {
  const tree = await load(name);
  const stump = await load('stronk_' + name);
  const crown = await load('kap_' + name);
  const original = bounds(tree(0));
  const grow = await load('groei_' + name);
  const heights = [2, 5, 8, 11, 15].map(t => bounds(grow(t)).max.y);
  assert(heights.every((h, i) => !i || h > heights[i - 1]), name);
  const mature = bounds(grow(15));
  for (const p of ['min', 'max']) assert(original[p].distanceTo(mature[p]) < .0001, name);
  // Ook de windstand van de afzonderlijke bladgroepen moet bij het wisselen gelijk zijn.
  const points = [];
  grow(15).traverse(o => {
    if (!o.isMesh) return;
    for (let i = 0; i < o.geometry.attributes.position.count; i++) {
      points.push(o.getVertexPosition(i, new Vector3()).applyMatrix4(o.matrixWorld));
    }
  });
  tree(0).traverse(o => {
    if (!o.isMesh) return;
    for (let i = 0; i < o.geometry.attributes.position.count; i++) {
      const v = o.getVertexPosition(i, new Vector3()).applyMatrix4(o.matrixWorld);
      assert(points.some(p => p.distanceToSquared(v) < 1e-8), name + ' wijkt af van het eindmodel');
    }
  });
  const joined = bounds(crown(0)).union(bounds(stump(0)));
  for (const p of ['min', 'max']) assert(original[p].distanceTo(joined[p]) < 0.0001, name);
  assert(bounds(crown(3.25)).max.x > original.max.x, name);
  assert(bounds(crown(5)).getSize(new Vector3()).length() < .001, name);
}
for (const model of ['boswerk', 'boswerk_jong']) {
  for (const i of [1, 2]) {
    const crew = await load(model);
    const log = (index, time) => crew(time).getObjectByName('Draaghout_' + index).getWorldPosition(new Vector3());
    const start = log(i, 4), carry = log(i, 6), end = log(i, 9.5);
    assert(start.y < .06 && carry.y > .14 && end.y < .06);
    assert(end.x < start.x - .4);
  }
}
console.log('Aanplant, groei, kap van vijf boomsoorten en beide draaganimaties gecontroleerd.');
