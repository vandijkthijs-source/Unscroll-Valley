import * as T from 'three';
import { staticModel, stockBatch, updateStock } from '../staticBatch';
import { stockedGrain } from '../grain';

function part(name: string, x: number, material = new T.MeshStandardMaterial()) {
  const mesh = new T.Mesh(new T.BoxGeometry(.2, .3, .1), material);
  mesh.name = name;
  mesh.position.x = x;
  return mesh;
}

it('houdt de wieken op hun spil en deelt alleen de geometrie', () => {
  const source = new T.Group(), blades = new T.Group();
  blades.position.set(.4, 1, .1);
  blades.rotation.z = .3;
  blades.scale.setScalar(.6);
  blades.add(part('A', -.5), part('B', .5));
  source.add(blades);
  const a = staticModel(source, 'molen_wieken');
  const b = staticModel(source, 'molen_wieken');
  expect(a.children[0].children).toHaveLength(1);
  expect((a.children[0].children[0] as T.Mesh).geometry).toBe((b.children[0].children[0] as T.Mesh).geometry);
  a.children[0].rotateZ(1);
  expect(b.children[0].rotation.z).toBeCloseTo(.3);
  expect(blades.children).toHaveLength(2);
  expect(a.children[0].position.equals(blades.position)).toBe(true);
});

it('bundelt het juiste hek en deelt de aren zonder de oogst van de buur te veranderen', () => {
  const src = new T.Group(), base = new T.Group();
  base.position.set(.5, 0, -.2);
  base.add(part('Hek_0_test', 2), part('Hek_1_test', -2), part('Gewas_graan_rijp', 0));
  src.add(base);
  const a = staticModel(src, 'graanakker', 1);
  const b = staticModel(src, 'graanakker', 2);
  const crop = (o: T.Object3D) => o.getObjectByName('Gewas_graan_rijp')!;
  crop(a).scale.y = .2;
  expect(crop(b).scale.y).toBe(1);
  expect(crop(b).position.equals(base.position)).toBe(true);
  expect(new T.Box3().setFromObject(a).min.x).toBeCloseTo(.4);
  expect(new T.Box3().setFromObject(b).max.x).toBeCloseTo(.6);
  expect(base.children.every(o => o.visible)).toBe(true);
});

it('behoudt afwijkende materialen en laat doorzichtige oppervlakken apart', () => {
  const src = new T.Group();
  src.add(part('A', 0), part('B', 1),
    part('Vuur', 2, new T.MeshStandardMaterial({ emissive: 0xff8200 })),
    part('Glas', 3, new T.MeshStandardMaterial({ transparent: true, opacity: .4 })));
  const packed = staticModel(src, 'voedsel');
  expect(packed.children).toHaveLength(3);
  expect((packed.getObjectByName('Glas') as T.Mesh<T.BufferGeometry,T.Material>).material.opacity).toBe(.4);
});

it('verandert het aantal schoven per kraam, met behoud van posities en geheugendeling', () => {
  const a = stockBatch(stockedGrain, 6), b = stockBatch(stockedGrain, 2);
  const original = stockedGrain(6);
  original.updateMatrixWorld(true);
  for (const n of [4, 0, 2, 10]) {
    updateStock(a, n);
    for (const mesh of a.children as T.InstancedMesh[]) {
      expect(mesh.count).toBe(Math.min(n, 6));
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new T.Matrix4();
        mesh.getMatrixAt(i, matrix);
        matrix.elements.forEach((v, j) => expect(v).toBeCloseTo(original.children[i].matrixWorld.elements[j]));
      }
    }
    expect(b.children.every(m => (m as T.InstancedMesh).count === 2)).toBe(true);
  }
});
