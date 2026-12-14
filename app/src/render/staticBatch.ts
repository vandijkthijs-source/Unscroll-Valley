import * as T from 'three';
import { SHADOW_LAYER } from './treeDetail';
import { entrance, houseWithDoor } from './doors';
import { coloredGeometry, type ColoredMesh } from './forestBatch';

// Alleen de basiskleur gaat naar de hoekpunten. Houd o.a. glans, lichtgevende
// ovenstenen, de binnenkant van de deur en schaduweigenschappen gescheiden.
const signatures = new WeakMap<T.Material, string>();
function signature(material: T.MeshStandardMaterial) {
  let key = signatures.get(material);
  if (!key) {
    key = JSON.stringify(material.toJSON(), (name, value) =>
      name === 'uuid' || name === 'name' || name === 'color' ? undefined : value);
    signatures.set(material, key);
  }
  return key;
}

function canMerge(mesh: ColoredMesh) {
  const m = mesh.material, g = mesh.geometry;
  return m.isMeshStandardMaterial && !m.transparent && !m.vertexColors &&
    !Object.values(m).some(v => v?.isTexture) && !!g.attributes.normal &&
    !g.attributes.skinIndex && !Object.keys(g.morphAttributes).length &&
    !('isInstancedMesh' in mesh) && g.drawRange.start === 0 && g.drawRange.count === Infinity;
}

// Alle matrices zijn al bijgewerkt. Bewaar het draaipunt in de oudergroep.
function pack(source: T.Object3D, pivot: T.Matrix4, combineShadows = true) {
  const result = new T.Group();
  result.name = source.name;
  pivot.decompose(result.position, result.quaternion, result.scale);
  const inverse = source.matrixWorld.clone().invert();
  const buckets = new Map<string, ColoredMesh[]>();
  source.traverseVisible(node => {
    const mesh = node as ColoredMesh;
    if (!mesh.isMesh) return;
    if (!canMerge(mesh)) {
      const copy = mesh.clone(false);
      const local = inverse.clone().multiply(mesh.matrixWorld);
      local.decompose(copy.position, copy.quaternion, copy.scale);
      result.add(copy);
      return;
    }
    const key = [mesh.castShadow, mesh.receiveShadow, signature(mesh.material)].join('/');
    const list = buckets.get(key);
    if (list) list.push(mesh);
    else buckets.set(key, [mesh]);
  });
  const shadows = new Map<string, ColoredMesh[]>();
  for (const meshes of buckets.values()) {
    const first = meshes[0];
    const material = first.material.clone();
    material.color.setScalar(1);
    material.vertexColors = true;
    const merged = new T.Mesh(coloredGeometry(meshes, inverse), material);
    merged.castShadow = first.castShadow;
    merged.receiveShadow = first.receiveShadow;
    result.add(merged);
    if (combineShadows && merged.castShadow && !material.alphaTest) {
      const key = [material.side, material.shadowSide].join('/');
      const list = shadows.get(key);
      if (list) list.push(merged);
      else shadows.set(key, [merged]);
    }
  }
  // De zon heeft alleen posities nodig. Elk draaipunt houdt zijn eigen silhouet.
  for (const group of shadows.values()) {
    if (group.length < 2) continue;
    const geometry = coloredGeometry(group);
    geometry.deleteAttribute('normal');
    geometry.deleteAttribute('color');
    const caster = new T.Mesh(geometry, group[0].material);
    caster.layers.set(SHADOW_LAYER);
    caster.castShadow = true;
    for (const mesh of group) mesh.castShadow = false;
    result.add(caster);
  }
  return result;
}

export function fieldEdges(root: T.Object3D, boundary: number) {
  root.traverse(o => {
    const part = /^(Hek|Paal)_([0-5])_/.exec(o.name);
    if (!part) return;
    const bit = 1 << Number(part[2]);
    o.visible = !!(boundary & bit) && (part[1] === 'Paal' || !(boundary & (bit << 6)));
  });
}

const templates = new WeakMap<T.Object3D, Map<number, T.Group>>();
const crops = new WeakMap<T.Object3D, T.Group>();

// Eén sjabloon per bronmodel en hekpatroon. Alleen de transforms zijn per plaatsing uniek.
export function staticModel(src: T.Object3D, type: string, boundary = 0) {
  let cache = templates.get(src);
  if (!cache) templates.set(src, cache = new Map());
  const mask = type === 'graanakker' ? boundary : 0;
  const cached = cache.get(mask);
  if (cached) return cached.clone();

  const entry = entrance(type);
  const source = entry ? houseWithDoor(src, entry) : src.clone();
  if (type === 'graanakker') fieldEdges(source, mask);
  source.updateMatrixWorld(true);
  let moving = type === 'molen_wieken' ? source.children[0] : source.getObjectByName('Deurscharnier');
  if (type === 'graanakker') {
    // Ook groen graan bevat duizenden driehoeken. Deel het gewas tussen alle hekpatronen.
    source.traverse(o => { if (!moving && o.name.startsWith('Gewas_graan_')) moving = o; });
  }
  let part: T.Group | undefined;
  if (moving) {
    const crop = type === 'graanakker';
    part = crop ? crops.get(src) : undefined;
    if (!part) {
      const pivot = source.matrixWorld.clone().invert().multiply(moving.matrixWorld);
      part = pack(moving, pivot);
      if (crop) crops.set(src, part);
    }
    moving.removeFromParent();
  }
  const result = pack(source, source.matrixWorld);
  if (part) result.add(part.clone());
  cache.set(mask, result);
  return result.clone();
}

type Stock = (count: number) => T.Group;
const crates = new WeakMap<Stock, T.Group>();

// De kist bevat zes vaste plekken. Een eigen count per kraam houdt graan
// tijdens het ophalen apart zichtbaar zonder nieuwe geometrie op te bouwen.
export function stockBatch(make: Stock, count: number) {
  let template = crates.get(make);
  if (!template) {
    const crate = make(6);
    crate.updateMatrixWorld(true);
    const unit = pack(crate.children[0], new T.Matrix4(), false);
    template = new T.Group();
    for (const product of unit.children as T.Mesh[]) {
      const mesh = new T.InstancedMesh(product.geometry, product.material, crate.children.length);
      for (const [i, child] of crate.children.entries()) mesh.setMatrixAt(i, child.matrixWorld);
      mesh.computeBoundingSphere();
      template.add(mesh);
    }
    crates.set(make, template);
  }
  const batch = template.clone();
  updateStock(batch, count);
  return batch;
}

export function updateStock(stock: T.Group, count: number) {
  for (const mesh of stock.children as T.InstancedMesh[]) mesh.count = Math.min(count, mesh.instanceMatrix.count);
}

export function disposeStock(stock?: T.Group) {
  if (stock) for (const mesh of stock.children as T.InstancedMesh[]) mesh.dispose();
}
