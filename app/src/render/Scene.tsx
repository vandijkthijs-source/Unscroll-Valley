import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

import { TreeSite } from '../core/forest';
import { Mist, Stump, TreeAnimation } from './Forest';
import { Hex, hexKey, parseHexKey } from '../core/hex';
import { StadMap, checkItemPlacement, footprintOf, itemAt } from '../core/map';
import { Tool } from '../state/sandbox';
import { CameraController } from './camera';
import { ItemModel, PlacedItem, placedTransform } from './models';
import { PALETTE } from './palette';
import { HexRings, RouteDots, Terrain } from './Terrain';
import { Walkers, type Orders } from './Walkers';
import { Blueprints } from './Blueprints';
import type { Blueprint } from '../core/tasks';

/** Zon uit de Blender-scène: van linksvoor, schaduwen vallen naar rechts. */
const SUN_OFFSET = new THREE.Vector3(-1.9, 8, 6.6);

function CameraRig({ controller }: { controller: CameraController }) {
  const set = useThree((s) => s.set);
  const size = useThree((s) => s.size);
  useLayoutEffect(() => {
    set({ camera: controller.camera });
  }, [controller, set]);
  useLayoutEffect(() => {
    controller.setSize(size.width, size.height);
  }, [controller, size.width, size.height]);
  return null;
}

function Sun({ controller }: { controller: CameraController }) {
  const light = useRef<THREE.DirectionalLight>(null);
  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const t = new THREE.Vector3(controller.target.u, 0, -controller.target.v);
    l.position.copy(t).add(SUN_OFFSET);
    l.target.position.copy(t);
    l.target.updateMatrixWorld();
    // schaduwgebied meeschalen met wat er in beeld is
    // bij een plat zicht reikt het beeld verder over de grond
    const reach = 1 / Math.max(0.35, Math.sin(controller.pitch));
    const half = Math.min(40, (Math.max(controller.width, controller.height) / controller.zoom) * 0.75 * reach + 1);
    const cam = l.shadow.camera;
    if (Math.abs(cam.right - half) > 0.01) {
      cam.left = -half;
      cam.right = half;
      cam.top = half;
      cam.bottom = -half;
      cam.updateProjectionMatrix();
    }
  });
  return (
    <directionalLight
      ref={light}
      intensity={2.1}
      color="#fff3df"
      castShadow
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-normalBias={0.02}
      shadow-camera-near={0.5}
      shadow-camera-far={40}
    />
  );
}

type ForestView = { tree?: TreeSite; planting: boolean; done: () => void; speed: number; mist: boolean };

function Items({ map, forest }: { map: StadMap; forest: ForestView }) {
  const active = forest.tree;
  const key = active && hexKey(active.anchor);
  const original = active && itemAt(map, active.anchor);
  return (
    <group>
      {[...map.items.values()].map((item) => (
        <Suspense key={item.id} fallback={null}>
          {hexKey(item.anchor) !== key && <PlacedItem item={item} map={map} />}
        </Suspense>
      ))}
      {[...map.cells].map(([k, cell]) => cell.stump && k !== key && (
        <Suspense key={k} fallback={null}><Stump cut={{ ...cell.stump, anchor: parseHexKey(k) }} /></Suspense>
      ))}
      {active && <Suspense key={`${key}:${forest.planting}:${active.type}`} fallback={original && !forest.planting ? <PlacedItem item={original} map={map} /> : null}>
        {!forest.planting && <Stump cut={active} />}
        <TreeAnimation tree={active} planting={forest.planting} done={forest.done} speed={forest.speed} />
      </Suspense>}
      {forest.mist && <Suspense fallback={null}><Mist map={map} /></Suspense>}
    </group>
  );
}

function Preview({ map, tool, hover, rotation }: { map: StadMap; tool: Tool; hover: Hex | null; rotation: number }) {
  const content = useMemo(() => {
    if (!hover) return null;
    switch (tool.kind) {
      case 'item': {
        const reason = checkItemPlacement(map, tool.type, hover, rotation);
        const cells = footprintOf({ type: tool.type, anchor: hover, rotation });
        return { cells, color: reason ? '#e0533d' : '#fffbe8', ghost: !reason };
      }
      case 'gum':
        return { cells: [hover], color: '#e0533d', ghost: false };
      case 'draai': {
        const item = itemAt(map, hover);
        return { cells: item ? footprintOf(item) : [hover], color: item ? '#ffd35c' : '#ffffff', ghost: false };
      }
      case 'kijk':
        return null;
      default:
        return { cells: [hover], color: '#fffbe8', ghost: false };
    }
  }, [map, tool, hover, rotation]);

  if (!content || !hover) return null;
  const t = placedTransform(hover, rotation);
  return (
    <group>
      <HexRings cells={content.cells} color={content.color} />
      {tool.kind === 'item' && content.ghost && (
        <Suspense fallback={null}>
          <group position={t.position} rotation={t.rotation}>
            <ItemModel type={tool.type} ghost />
          </group>
        </Suspense>
      )}
    </group>
  );
}

export type SceneProps = Orders & {
  forest: ForestView;
  map: StadMap;
  controller: CameraController;
  tool: Tool;
  hover: Hex | null;
  placeRotation: number;
  route: readonly Hex[] | null;
  routeFrom: Hex | null;
  selected: string | null;
  /** Schaduwen uit het rusten (core/tasks.ts). */
  blueprints?: readonly Blueprint[];
};

export function Scene({ forest, command, finishOrder, map, controller, tool, hover, placeRotation, route, routeFrom, selected, blueprints }: SceneProps) {
  const picked = selected ? map.items.get(selected) : undefined;
  return (
    <>
      <CameraRig controller={controller} />
      <color attach="background" args={[PALETTE.lucht]} />
      <hemisphereLight args={['#fff8ec', '#5f7f45', 1.35]} />
      <Sun controller={controller} />
      <Terrain map={map} />
      <Items map={map} forest={forest} />
      <Suspense fallback={null}>
        <group visible={!forest.tree}><Walkers map={map} command={command} finishOrder={finishOrder} /></group>
      </Suspense>
      {blueprints && blueprints.length > 0 && <Blueprints blueprints={blueprints} />}
      <Preview map={map} tool={tool} hover={hover} rotation={placeRotation} />
      {picked && <HexRings cells={footprintOf(picked)} color="#ffd35c" />}
      {route && <RouteDots route={route} />}
      {routeFrom && !route && <HexRings cells={[routeFrom]} color="#ffd35c" />}
      {route && <HexRings cells={route} color="#ffd35c" opacity={0.6} />}
    </>
  );
}

