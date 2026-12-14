import { useFrame } from '@react-three/fiber';
import { prepareCrew, showCrew, TreeTrip } from './treeTrip';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { Cut, TreeSite, mistBorder } from '../core/forest';
import { hexToPoint } from '../core/hex';
import { StadMap } from '../core/map';
import { placedTransform, useModel } from './models';

export function Stump({ cut }: { cut: Cut }) {
  const model = useModel(`stronk_${cut.type}`);
  const obj = useMemo(() => model.scene.clone(), [model]);
  return <group {...placedTransform(cut.anchor, cut.rotation)}><primitive object={obj} /></group>;
}

// Eén klok houdt de twee bewoners, hun gereedschap en de boom bij elkaar.
export function TreeAnimation({ trip, tree, planting, done, speed }: {
  trip: TreeTrip; tree: TreeSite; planting: boolean; done: () => void; speed: number;
}) {
  const top = useModel(planting ? `groei_${tree.type}` : `kap_${tree.type}`);
  const crew = useModel(planting ? 'aanplant' : tree.type.startsWith('jonge_') ? 'boswerk_jong' : 'boswerk');
  const duration = planting ? 15 : 10;
  const rigs = useMemo(() => [top, crew].map(g => {
    const obj = clone(g.scene);
    const mixer = new THREE.AnimationMixer(obj);
    for (const clip of g.animations) {
      const action = mixer.clipAction(clip);
      action.clampWhenFinished = true;
      action.setLoop(THREE.LoopOnce, 1).play();
    }
    obj.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.castShadow = o.receiveShadow = true;
        if (o instanceof THREE.SkinnedMesh) o.frustumCulled = false;
      }
    });
    return { obj, mixer };
  }), [top, crew]);
  useLayoutEffect(() => {
    rigs[1].mixer.update(0);
    prepareCrew(trip, rigs[1].obj);
  }, [rigs, trip]);
  const elapsed = useRef(0);
  useFrame((_, dt) => {
    if (!showCrew(trip, rigs[1].obj)) return;
    if (elapsed.current >= duration) return;
    const step = Math.min(dt, .1) * speed;
    elapsed.current += step;
    for (const { mixer } of rigs) mixer.update(step);
    if (elapsed.current >= duration) done();
  }, -0.5);
  return (
    <group {...placedTransform(tree.anchor, tree.rotation)}>
      {rigs.map(({ obj }) => <primitive key={obj.uuid} object={obj} />)}
    </group>
  );
}

// Alleen de buitenrand, in drie gedeelde tekenopdrachten. Geen extra kaartcellen.
export function Mist({ map }: { map: StadMap }) {
  const model = useModel('nevelland');
  const layers = useMemo(() => {
    const border = mistBorder(map);
    const batches: THREE.InstancedMesh[] = [];
    model.scene.updateMatrixWorld(true);
    model.scene.traverse(o => {
      if (!(o instanceof THREE.Mesh)) return;
      const mat = new THREE.MeshBasicMaterial({ color: o.material.color, transparent: true,
        opacity: .38, depthWrite: false });
      const batch = new THREE.InstancedMesh(o.geometry, mat, border.length);
      border.forEach((h, i) => {
        const { u, v } = hexToPoint(h);
        const transform = new THREE.Matrix4().makeScale(1.09, .69, 1.09);
        transform.setPosition(u, -.025, -v);
        batch.setMatrixAt(i, transform.multiply(o.matrixWorld));
      });
      batches.push(batch);
    });
    return batches;
  }, [model, map]);
  useEffect(() => () => {
    for (const layer of layers) {
      layer.dispose();
      if (!Array.isArray(layer.material)) layer.material.dispose();
    }
  }, [layers]);
  useFrame(({ clock }) => {
    layers.forEach((o, i) => {
      o.position.x = .024 * Math.sin(clock.elapsedTime * .4 + i);
      o.position.y = .012 * Math.cos(clock.elapsedTime * .52 + i);
    });
  });
  return <group>{layers.map(o => <primitive key={o.uuid} object={o} />)}</group>;
}
