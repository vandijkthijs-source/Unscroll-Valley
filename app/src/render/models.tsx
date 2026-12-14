import { Assembly } from './Assembly';
import { grainOnDisplay, stockedBread } from './baking';
import { fieldBoundary } from '../core/grain';
import { cropHeight, stockedGrain } from './grain';
import { campfireModel } from './campfire';
import { stockedFish } from './fishing';
import { useFrame, useLoader } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

import { ITEMS, ItemTypeId } from '../core/catalog';
import { bridgeWorkSide } from '../core/meeting';
import { Hex, hexToPoint, pointToHex } from '../core/hex';
import { Placed, StadMap, stageOf } from '../core/map';
import { previewStage, showsWork, subscribeBuildPreview } from './buildPreview';
import { crewState, subscribeWork } from './work';
import { doorOpen } from './doors';
import { disposeStock, fieldEdges, staticModel, stockBatch, updateStock } from './staticBatch';
import { MODEL_FILES, MODEL_META, ModelName } from './models.generated';

type GLTFResult = { scene: THREE.Group; animations: THREE.AnimationClip[] };

export function useModel(name: ModelName): GLTFResult {
  return useLoader(GLTFLoader, MODEL_FILES[name] as unknown as string) as unknown as GLTFResult;
}

const prepared = new WeakSet<THREE.Object3D>();

/** Schaduwen aan en materialen iets matter, één keer per geladen model. */
function prepare<T extends THREE.Object3D>(root: T): T {
  if (prepared.has(root)) return root;
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    // vuur geeft licht: geen schaduw werpen of ontvangen
    const fire = mats.some((m) => m.name.startsWith('V2 Vuur') || m.name === 'Gloeikool' || m.name === 'Sintels');
    mesh.castShadow = !fire;
    mesh.receiveShadow = !fire;
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (std.isMeshStandardMaterial) {
        std.metalness = 0;
        std.roughness = Math.max(std.roughness, 0.7);
      }
    }
  });
  prepared.add(root);
  return root;
}

const ghostCache = new WeakMap<THREE.Object3D, THREE.Object3D>();

/** Doorzichtige kopie voor de plaatsingsvoorvertoning. */
function ghostOf(root: THREE.Object3D): THREE.Object3D {
  let ghost = ghostCache.get(root);
  if (!ghost) {
    ghost = root.clone(true);
    ghost.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const toGhost = (m: THREE.Material) => {
        const c = m.clone();
        c.transparent = true;
        c.opacity = 0.55;
        c.depthWrite = false;
        return c;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(toGhost) : toGhost(mesh.material);
    });
    ghostCache.set(root, ghost);
  }
  return ghost;
}

function Wieken({ ghost, phase = 0 }: { ghost?: boolean; phase?: number }) {
  const gltf = useModel('molen_wieken');
  const meta = MODEL_META.molen_wieken;
  const rig = useMemo(() => {
    const src = prepare(gltf.scene);
    const obj = ghost ? ghostOf(src).clone(true) : staticModel(src, 'molen_wieken');
    const node = obj.children[0] ?? obj;
    return {
      obj,
      node,
      base: node.quaternion.clone(),
      axis: new THREE.Vector3(...meta.axis).normalize(),
      turn: new THREE.Quaternion(),
    };
  }, [gltf, ghost, meta.axis]);
  const angle = useRef(phase);
  useFrame((_, dt) => {
    angle.current += (meta.direction * Math.PI * 2 * Math.min(dt, 0.1)) / meta.secondsPerTurn;
    rig.turn.setFromAxisAngle(rig.axis, angle.current);
    rig.node.quaternion.copy(rig.turn).multiply(rig.base);
  });
  return <primitive object={rig.obj} />;
}

export function ItemModel({ type, ghost, phase, item, map }: { map?: StadMap; item?: Placed; type: ItemTypeId; ghost?: boolean; phase?: number }) {
  const def = ITEMS[type];
  // bouwfases: elke fase is een eigen model, allemaal vooraf geladen zodat wisselen niet knippert;
  // de voorvertoning bij het plaatsen toont het afgebouwde item
  const files = useMemo(
    () => (def.stages ?? [{ model: def.model }]).map((s) => MODEL_FILES[s.model as ModelName] as unknown as string),
    [def],
  );
  const all = useLoader(GLTFLoader, files) as unknown as GLTFResult[];
  const subscribe = subscribeBuildPreview;
  const preview = useSyncExternalStore(subscribe, () => (item ? previewStage(item.id) : null));
  const shown = item && def.stages ? (preview ?? stageOf(item)) : null;
  // in het spel werkt de ploeg alleen als de bewoners er echt naartoe gelopen zijn (render/work.ts)
  const crew = useSyncExternalStore(subscribeWork, () => crewState(item?.id));
  // ▶ Bekijk bouwen is een demo: daar werkt de ploeg altijd
  const boundary = type === 'graanakker' && item && map ? fieldBoundary(map, item) : 63 | (1 << 10);
  const fieldAngle = type === 'graanakker' && item ? -item.rotation * Math.PI / 3 : 0;
  const breadCount = item?.food?.brood ?? 0;
  const grainCount = item?.food?.graan ?? 0;
  const fishCount = item?.food?.vis ?? 0;
  const working = !item || !def.work || shown === null ? false
    : preview !== null ? showsWork(item, shown, true)
    : crew === 'vrij' ? showsWork(item, shown, false)
    : crew === 'hier' && showsWork(item, shown, true);
  const gltf =
    shown !== null
      ? all[shown]
      : def.stages
        ? all[def.stages.findIndex((s) => s.model === def.model)]
        : all[0];
  const rig = useMemo(() => {
    const src = prepare(gltf.scene);
    const base = type === 'kampvuur' ? campfireModel(src) : src;
    const obj = ghost ? ghostOf(base).clone(true)
      : type === 'kampvuur' ? base.clone(true) : staticModel(base, type, boundary);
    if (type === 'graanakker') {
      obj.rotation.y = fieldAngle;
      if (ghost) fieldEdges(obj, boundary);
    }
    const hinge = obj.getObjectByName('Deurscharnier');
    // kampvuur: vlammen flakkeren elk op een eigen ritme om hun voet
    const flames: { node: THREE.Object3D; base: THREE.Vector3; turn: number; seed: number }[] = [];
    obj.traverse((o) => {
      if (o.name.includes('Vlam')) {
        flames.push({ node: o, base: o.scale.clone(), turn: o.rotation.y, seed: flames.length * 2.1 + (phase ?? 0) });
      }
    });
    const crop = type === 'graanakker' ? obj.getObjectByName('Gewas_graan_rijp') : undefined;
    return { obj, flames, hinge, crop };
  }, [gltf, ghost, phase, type, fieldAngle, boundary]);
  const stock = useMemo(() => {
    const grain = grainCount ? stockBatch(stockedGrain, grainCount) : undefined;
    const bread = breadCount ? stockBatch(stockedBread, breadCount) : undefined;
    const fish = fishCount ? stockBatch(stockedFish, fishCount) : undefined;
    return { grain, bread, fish };
  }, [grainCount, breadCount, fishCount]);
  useEffect(() => () => {
    disposeStock(stock.grain);
    disposeStock(stock.bread);
    disposeStock(stock.fish);
  }, [stock]);
  useFrame(({ clock }, dt) => {
    if (stock.grain && item) updateStock(stock.grain, grainOnDisplay(item));
    if (rig.crop && item) rig.crop.scale.setY(cropHeight(item));
    if (rig.hinge && item) {
      const target = doorOpen(item) ? Math.PI * 0.53 : 0;
      rig.hinge.rotation.set(0, THREE.MathUtils.damp(rig.hinge.rotation.y, target, 11, dt), 0);
    }
    const t = clock.elapsedTime;
    for (const f of rig.flames) {
      const h = 1 + 0.16 * Math.sin(t * 9.1 + f.seed) + 0.08 * Math.sin(t * 15.7 + f.seed * 1.9);
      const w = 1 + 0.07 * Math.sin(t * 7.3 + f.seed * 0.7);
      f.node.scale.set(f.base.x * w, f.base.y * h, f.base.z * w);
      f.node.rotation.set(f.node.rotation.x, f.turn + 0.35 * Math.sin(t * 2.3 + f.seed), f.node.rotation.z);
    }
  });
  return (
    <group scale={def.scale ?? 1}>
      <primitive object={rig.obj} />
      {stock.grain && <primitive object={stock.grain} />}
      {stock.bread && <primitive object={stock.bread} />}
      {stock.fish && <primitive object={stock.fish} />}
      {type === 'molen' && <Wieken ghost={ghost} phase={phase} />}
      {item && def.work && working && (
        type === 'brug' && map ? (
          <BridgeCrew map={map} item={item} phase={phase ?? 0} />
        ) : <WorkCrew model={def.work.model as ModelName} phase={phase ?? 0} />
      )}
    </group>
  );
}

// Kies één keer per bouwplek. Een wisseling van bouwfase mag de ploeg niet verplaatsen.
function BridgeCrew({ map, item, phase }: { map: StadMap; item: Placed; phase: number }) {
  const group = useRef<THREE.Group>(null);
  const planned = useRef<StadMap | null>(null);
  useFrame(({ scene }) => {
    if (!group.current || planned.current === map) return;
    const starts: Hex[] = [];
    for (const id of [1, 2]) {
      const walker = scene.getObjectByName(`Bewoner-${id}`);
      if (walker?.visible) starts.push(pointToHex({ u: walker.position.x, v: -walker.position.z }));
    }
    const camp = [...map.items.values()].find(o => o.type === 'kampvuur');
    if (starts.length < 2 && camp) starts.push(camp.anchor);
    if (starts.length < 2 && !camp) {
      group.current.visible = false;
      return;
    }
    const side = bridgeWorkSide(map, item, starts);
    group.current.visible = side !== null;
    group.current.rotation.y = side === 1 ? Math.PI : 0;
    planned.current = map;
  });
  return (
    <group ref={group} visible={false}>
      <WorkCrew model="brug_werk" phase={phase} />
    </group>
  );
}

/** Bewoners aan het werk: een herhalende animatie van 5 s met hamer en werkstuk. */
function WorkCrew({ model, phase }: { model: ModelName; phase: number }) {
  const gltf = useModel(model);
  const rig = useMemo(() => {
    const obj = cloneSkinned(prepare(gltf.scene));
    const mixer = new THREE.AnimationMixer(obj);
    for (const clip of gltf.animations) {
      const action = mixer.clipAction(clip);
      action.setLoop(THREE.LoopRepeat, Infinity);
      action.play();
    }
    // elk werkplek een eigen moment in de lus, zodat twee ploegen niet gelijk slaan
    mixer.setTime(phase);
    return { obj, mixer };
  }, [gltf, phase]);
  useFrame((_, dt) => {
    rig.mixer.update(Math.min(dt, 0.1));
  });
  return <primitive object={rig.obj} />;
}

export function placedTransform(anchor: Hex, rotation: number) {
  const p = hexToPoint(anchor);
  return {
    position: [p.u, 0, -p.v] as [number, number, number],
    rotation: [0, (rotation * Math.PI) / 3, 0] as [number, number, number],
  };
}

export function PlacedItem({ item, map, run }: { item: Placed; map: StadMap; run?: Placed }) {
  const t = placedTransform(item.anchor, item.rotation);
  const model = <ItemModel item={item} map={map} type={item.type} phase={(item.anchor.q * 1.7 + item.anchor.r * 2.3) % (Math.PI * 2)} />;
  return (
    <group position={t.position} rotation={t.rotation}>
      {run ? <Assembly run={run}>{model}</Assembly> : model}
    </group>
  );
}
