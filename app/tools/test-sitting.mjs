import { it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import ts from 'typescript';
async function loadModule(name) {
  const source = readFileSync(`src/render/${name}.ts`, 'utf8');
  const js = ts.transpile(source, { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext })
    .replace(/from ['"](three[^'"]*)['"]/g, (_, path) => 'from ' + JSON.stringify(import.meta.resolve(path)));
  return import('data:text/javascript,' + encodeURIComponent(js));
}
async function loadModel(name) {
  const file = readFileSync(`assets/models/${name}.glb`);
  return new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '');
}
const { REST_SECONDS, sittingPose } = await loadModule('sitting');
const { resident, converse } = await loadModule('resident');
const { entrances, houseWithDoor, passage, VISIT_TIME, doorOpen, holdDoor } = await loadModule('doors');

it('Teun zit op de stam, houdt zijn voeten stil en staat weer op', async () => {
    const { scene, animations } = await loadModel('teun');
    const bone = name => scene.getObjectByName(name);
    const pose = sittingPose(scene);
    const mixer = new THREE.AnimationMixer(scene);
    const walk = mixer.clipAction(animations[0]);
    walk.play();
    mixer.update(0.35);
    walk.stop();
    const foot = () => bone('VoetL').getWorldPosition(new THREE.Vector3());
    const start = foot();
    for (const t of [0, 0.4, 2, 4.7, REST_SECONDS]) {
        pose(t, 0.058);
        assert.ok(foot().distanceTo(start) < 0.001);
        if (t === 2) {
            assert.ok(Math.abs(bone('Bekken').getWorldPosition(new THREE.Vector3()).y - 0.0748) < 10 ** -4);
            assert.ok(Math.abs(bone('ScheenL').getWorldPosition(new THREE.Vector3()).y - 0.0756) < 10 ** -3);
        }
    }
    assert.ok(Math.abs(bone('Bekken').position.y - 0.099) < 10 ** -4);
});

it('de bewoners hebben eigen kapsels en gebaren om de beurt', async () => {
  const { scene } = await loadModel('teun');
  for (const second of [false, true]) {
    const model = resident(scene, second);
    assert.ok(model.getObjectByName(second ? 'Lang blond haar' : 'Kort blond haar'));
    const pose = sittingPose(model);
    pose(2, 0.058);
    const arm = model.getObjectByName(second ? 'OnderarmR' : 'OnderarmL');
    const before = arm.quaternion.clone();
    converse(model, 1.4, second);
    assert.equal(before.angleTo(arm.quaternion) > 0.1, !second);
    pose(2, 0.058);
    converse(model, 4.6, second);
    assert.equal(before.angleTo(arm.quaternion) > 0.1, second);
  }
});

for (const [type, e] of Object.entries(entrances)) {
  it(type + ' heeft een vrije doorgang en sluit tussen binnenkomst en vertrek', async () => {
    const { scene } = await loadModel(type);
    const house = houseWithDoor(scene, e);
    house.rotation.set(0, 0, 0);
    const hinge = house.getObjectByName('Deurscharnier');
    const ray = new THREE.Raycaster(new THREE.Vector3(e.x, 0.15, 1), new THREE.Vector3(0, 0, -1));
    function frontDepth(angle) {
      hinge.rotation.y = angle;
      house.updateMatrixWorld(true);
      return ray.intersectObject(house)[0].point.z;
    }
    assert.ok(frontDepth(0) >= e.z - 0.005);
    assert.ok(frontDepth(1.65) < e.z - 0.15);
    assert.ok(frontDepth(0) >= e.z - 0.005);
    const item = {};
    for (const t of [0.1, 0.75, 2.4, 4.05, 4.7]) {
      const state = passage(t, e);
      holdDoor(item, 1, state.open);
      assert.equal(doorOpen(item), t !== 2.4);
      assert.equal(state.exiting, t > VISIT_TIME / 2);
      assert.equal(state.visible, t !== 2.4);
    }
    holdDoor(item, 2, true);
    holdDoor(item, 1, false);
    assert.ok(doorOpen(item));
    holdDoor(item, 2, false);
    assert.ok(!doorOpen(item));
  });
}

it('precies één spreker per beurt, vijf symbolen en pauzes', async () => {
  const { speechBubble } = await loadModule('bubbles');
  const models = [new THREE.Group(), new THREE.Group()];
  const bubbles = models.map(speechBubble);
  const icons = new Set();
  for (let i = 0; i < 10; i++) {
    for (const [j, bubble] of bubbles.entries()) {
      bubble(3.2 * i + 1, !!j, 140, true);
      const sprite = models[j].children[0];
      assert.equal(sprite.visible, i % 2 === j);
      if (sprite.visible) icons.add(sprite.material.map);
      bubble(3.2 * i + 3, !!j, 140, true);
      assert.equal(sprite.visible, false);
    }
  }
  assert.equal(icons.size, 5);
});
