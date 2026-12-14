/**
 * Bomen, struiken, keien en bloemen in gedeelde tekenopdrachten.
 * Elk natuurmodel wordt één InstancedMesh voor alle exemplaren van die soort,
 * in plaats van een eigen kopie per tegel. Dat houdt een groot bos vlot.
 */
import { useFrame, useLoader } from '@react-three/fiber';
import { memo, useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import { ITEMS, ItemTypeId } from '../core/catalog';
import { Tree, isTree } from '../core/forest';
import { treeModels } from './treeDetail';
import { Placed } from '../core/map';
import { forestBatch, forestGeometry } from './forestBatch';
import { MODEL_FILES, ModelName } from './models.generated';

/** Natuur zonder bouwfases of werkploeg: die mag gedeeld getekend worden. */
export function isSharedNature(type: ItemTypeId): boolean {
  const def = ITEMS[type];
  return def.category === 'natuur' && !def.stages && !def.work;
}

const trees: Record<Tree, number> = {
  zomereik: require('../../assets/trees/zomereik.glb'),
  els: require('../../assets/trees/els.glb'),
  linde: require('../../assets/trees/linde.glb'),
  jonge_eik: require('../../assets/trees/jonge_eik.glb'),
  jonge_linde: require('../../assets/trees/jonge_linde.glb'),
};

const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: THREE.DoubleSide });

function russet(source: THREE.BufferGeometry) {
  const geo = source.clone();
  const colors = geo.attributes.color;
  for (let i = 0; i < colors.count; i++) {
    const g = colors.getY(i);
    if (g > colors.getX(i) && g > colors.getZ(i)) {
      colors.setXYZ(i, Math.min(1, g * 2.4), g * .65, g * .07);
    }
  }
  return geo;
}

const Batch = memo(function Batch({ type, items, autumn }: { autumn?: boolean; type: ItemTypeId; items: Placed[] }) {
  const def = ITEMS[type];
  const source = isTree(type) ? trees[type] : MODEL_FILES[def.model as ModelName];
  const gltf = useLoader(GLTFLoader, source as unknown as string) as unknown as { scene: THREE.Group };
  const levels = useMemo(() => {
    if (!isTree(type)) return;
    const trees = treeModels(gltf.scene);
    return autumn ? { near: russet(trees.near), middle: russet(trees.middle), far: russet(trees.far) } : trees;
  }, [type, gltf.scene, autumn]);
  useEffect(() => () => {
    if (autumn && levels) Object.values(levels).forEach(g => g.dispose());
  }, [levels, autumn]);
  const geometry = useMemo(() => levels?.near ?? forestGeometry(gltf.scene), [levels, gltf.scene]);
  const batch = useMemo(() => forestBatch(geometry, matte, items, def.scale ?? 1, levels), [geometry, items, def.scale, levels]);
  useFrame(({ camera }) => batch.update(camera));
  // De drie boomgeometrieën horen bij de GLTF-cache.
  useEffect(() => () => { if (!levels) geometry.dispose(); }, [geometry, levels]);
  useEffect(() => () => {
    batch.mesh.dispose();
    batch.caster?.dispose();
  }, [batch]);
  return <>
    <primitive object={batch.mesh} />
    {batch.caster && <primitive object={batch.caster} />}
  </>;
}, (a, b) => a.autumn === b.autumn && a.type === b.type && a.items.length === b.items.length && a.items.every((item, i) => item === b.items[i]));

export function Vegetation({ items, autumn }: { autumn?: boolean; items: Placed[] }) {
  const groups = useMemo(() => {
    const byType = new Map<ItemTypeId, Placed[]>();
    for (const item of items) {
      const list = byType.get(item.type);
      if (list) list.push(item);
      else byType.set(item.type, [item]);
    }
    return [...byType];
  }, [items]);
  return <>{groups.map(([type, list]) => <Batch autumn={autumn} key={type} type={type} items={list} />)}</>;
}
