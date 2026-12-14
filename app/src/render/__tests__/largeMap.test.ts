import { frameBudget } from '../frameBudget';
import * as T from 'three';
import { hex } from '../../core/hex';
import { placeItem, placePath, setTerrain, WATER } from '../../core/map';
import { field, okMap } from '../../core/__tests__/helpers';
import { storeFood } from '../../core/fishing';
import { CameraController } from '../camera';
import { forestBatch, forestGeometry } from '../forestBatch';
import { buildPart, terrainParts } from '../terrainParts';
import { buildTerrain } from '../terrainGeometry';

it('bouwt op de deelgrens beide kanten van een pad en oever opnieuw', () => {
  const base = okMap(placePath(field(9), hex(3, 0)));
  const old = terrainParts(base);
  const oldParts = old.map(part => ({ ...part, mesh: buildPart(base, part) }));
  for (const change of [placePath(base, hex(4, 0)), setTerrain(base, hex(4, 0), WATER),
    placeItem(base, 'graanakker', hex(4, 0))]) {
    const map = okMap(change);
    const parts = terrainParts(map);
    const changed = parts.filter(p => !old.some(o => o.signature === p.signature));
    expect(changed.map(p => p.key)).toEqual(expect.arrayContaining(['0,0', '1,0']));
    expect(changed.length).toBeLessThan(old.length);
    let faces = 0;
    for (const p of parts) {
      const match = oldParts.find(o => o.signature === p.signature);
      const built = buildPart(map, p);
      if (match) {
        expect(match.mesh.land.position.length).toBe(built.land.position.length);
        expect(match.mesh.land.position.every((x, i) => x === built.land.position[i])).toBe(true);
        expect(match.mesh.water.position).toEqual(built.water.position);
      }
      faces += built.land.triangleCount + built.water.triangleCount;
    }
    const full = buildTerrain(map);
    expect(faces).toBe(full.land.triangleCount + full.water.triangleCount);
  }
});

it('hergebruikt de volledige grond bij voorraadwijzigingen', () => {
  const map = okMap(placeItem(field(5), 'voedsel', hex(0, 0)));
  expect(terrainParts(storeFood(map, 'i1', { vis: 2, graan: 0, brood: 0 }))).toEqual(terrainParts(map));
});

it('behoudt lokale vorm en kleur en ververst de zichtbare instanties na pannen', () => {
  const scene = new T.Group();
  const mat = new T.MeshStandardMaterial({ color: 0x78a740 });
  const tree = new T.Mesh(new T.BoxGeometry(.4, 1, .4), mat);
  tree.position.y = .5;
  scene.add(tree);
  const geometry = forestGeometry(scene);
  expect(geometry.boundingSphere!.center.y).toBeCloseTo(.5);
  expect(geometry.attributes.color.getX(0)).toBeCloseTo(mat.color.r);
  const items = [0, 12].map(r => ({ type: 'els' as const, id: String(r), anchor: hex(0, r), rotation: 0 }));
  const batch = forestBatch(geometry, mat, items, 1);
  const c = new CameraController();
  c.setSize(300, 400);
  c.zoom = 120;
  for (const r of [0, 6, 12, 0]) {
    c.target = { u: 0, v: r };
    c.update();
    batch.update(c.camera);
    expect(batch.mesh.count).toBe(r === 6 ? 0 : 1);
    if (r !== 6) {
      const matrix = new T.Matrix4();
      batch.mesh.getMatrixAt(0, matrix);
      expect(matrix.elements[14]).toBeCloseTo(-r);
    }
    const version = batch.mesh.instanceMatrix.version;
    batch.update(c.camera);
    expect(batch.mesh.instanceMatrix.version).toBe(version);
  }
});

it('reageert op langdurige vertraging en herstelt de scherpte pas bij stabiele beelden', () => {
  const meter = frameBudget();
  let ceiling = 2;
  function frames(count: number, dt: number) {
    for (let i = 0; i < count; i++) ceiling = meter(dt, ceiling)?.ceiling ?? ceiling;
  }
  frames(30, .034);
  expect(ceiling).toBe(2);
  frames(1, 2);
  frames(30, .034);
  expect(ceiling).toBe(2);
  frames(30, .034);
  expect(ceiling).toBe(1.75);
  frames(480, 1 / 60);
  expect(ceiling).toBe(2);
  frames(500, .05);
  expect(ceiling).toBe(.85);
});
