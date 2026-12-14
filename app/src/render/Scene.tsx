import type { Moment } from '../core/agenda';
import type { Needs } from '../core/needs';
import { activeAssemblies, finishAssembly, subscribeBuildPreview } from './buildPreview';
import { useFrame, useThree } from '@react-three/fiber';
import { Suspense, useSyncExternalStore, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

import type { TreeTrip } from './treeTrip';
import { TreeSite } from '../core/forest';
import { Mist, Stump, TreeAnimation } from './Forest';
import { Hex, hexKey, parseHexKey } from '../core/hex';
import { StadMap, dockRotation, checkItemPlacement, footprintOf, itemAt } from '../core/map';
import { Tool } from '../state/sandbox';
import { CameraController } from './camera';
import { ItemModel, PlacedItem, placedTransform } from './models';
import { PALETTE } from './palette';
import { HexRings, RouteDots, Terrain } from './Terrain';
import { Walkers, type Orders } from './Walkers';
import { Vegetation, isSharedNature } from './Vegetation';
import { Blueprints, type PlanView } from './Blueprints';
import { DayNight, Zzz } from './DayNight';
import { PathPreview } from './PathPreview';
import type { WorkTarget } from './work';

import { frameBudget } from './frameBudget';
import { Detail, SHADOW_LAYER, detailAt, shadowSchedule, shadowSize } from './treeDetail';
import { SUN_OFFSET } from './forestBatch';

export function WebFrameMeter({ onSample }: { onSample: (fps: number, ceiling: number) => void }) {
  const meter = useMemo(() => frameBudget(), []);
  useFrame(({ viewport }, dt) => {
    const sample = meter(dt, viewport.dpr);
    if (sample) onSample(sample.fps, sample.ceiling);
  });
  return null;
}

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
  const refresh = useMemo(() => shadowSchedule(), []);
  const detail = useRef<Detail | undefined>(undefined);
  useFrame((_, dt) => {
    const l = light.current;
    if (!l) return;
    // Gewone objecten blijven op laag 0. Alleen de zon ziet ook de aparte schaduwmodellen.
    const level = detailAt(controller.zoom, detail.current);
    const changed = detail.current !== level;
    if (changed) {
      l.shadow.camera.layers.enable(SHADOW_LAYER);
      l.shadow.mapSize.setScalar(shadowSize[level]);
      detail.current = level;
    }
    // schaduwgebied meeschalen met wat er in beeld is
    // bij een plat zicht reikt het beeld verder over de grond
    const reach = 1 / Math.max(0.35, Math.sin(controller.pitch));
    const half = Math.min(40, (Math.max(controller.width, controller.height) / controller.zoom) * 0.75 * reach + 1);
    if (!refresh(dt, level, controller.target.u, controller.target.v, half)) return;
    const t = l.target.position.set(controller.target.u, 0, -controller.target.v);
    l.position.copy(t).addScaledVector(SUN_OFFSET, 3);
    l.target.updateMatrixWorld();
    l.shadow.needsUpdate = true;
    const cam = l.shadow.camera;
    const resized = Math.abs(cam.right - half) > .01;
    if (resized) {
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
      name="zon"
      intensity={2.1}
      color="#fff3df"
      castShadow
      shadow-autoUpdate={false}
      shadow-bias={-0.0004}
      shadow-normalBias={0.02}
      shadow-camera-near={0.5}
      shadow-camera-far={80}
    />
  );
}

type ForestView = { trip?: TreeTrip; tree?: TreeSite; planting: boolean; done: () => void; speed: number; mist: boolean };

function Items({ map, forest, autumn }: { autumn?: boolean; map: StadMap; forest: ForestView }) {
  const runs = useSyncExternalStore(subscribeBuildPreview, activeAssemblies);
  useLayoutEffect(() => {
    for (const run of runs.values()) {
      if (map.items.get(run.id)?.type !== run.type) finishAssembly(run);
    }
  }, [runs, map.items]);
  const active = forest.tree;
  const key = active && hexKey(active.anchor);
  const original = active && itemAt(map, active.anchor);
  const stumps = useMemo(() => [...map.cells].filter(([, cell]) => cell.stump), [map.cells]);
  // natuur gedeeld tekenen; gebouwen, vuur en de boom die nu gekapt of geplant wordt houden een eigen model
  const { nature, others } = useMemo(() => {
    const all = [...map.items.values()].filter(item => hexKey(item.anchor) !== key);
    const shared = (item: typeof all[number]) => isSharedNature(item.type) && !runs.has(item.id);
    return { nature: all.filter(shared), others: all.filter(item => !shared(item)) };
  }, [map.items, key, runs]);
  return (
    <group>
      <Suspense fallback={null}><Vegetation autumn={autumn} items={nature} /></Suspense>
      {others.map((item) => (
        <Suspense key={item.id} fallback={null}>
          <PlacedItem item={item} map={map} run={runs.get(item.id)} />
        </Suspense>
      ))}
      {stumps.map(([k, cell]) => cell.stump && k !== key && (
        <Suspense key={k} fallback={null}><Stump cut={{ ...cell.stump, anchor: parseHexKey(k) }} /></Suspense>
      ))}
      {active && <Suspense key={`${key}:${forest.planting}:${active.type}`} fallback={original && !forest.planting ? <PlacedItem item={original} map={map} /> : null}>
        {!forest.planting && <Stump cut={active} />}
        <TreeAnimation trip={forest.trip!} tree={active} planting={forest.planting} done={forest.done} speed={forest.speed} />
      </Suspense>}
      {forest.mist && <Suspense fallback={null}><Mist map={map} /></Suspense>}
    </group>
  );
}

function Preview({ map, tool, hover, rotation }: { map: StadMap; tool: Tool; hover: Hex | null; rotation: number }) {
  const content = useMemo(() => {
    if (!hover) return null;
    switch (tool.kind) {
      case 'item':
      case 'verplaats': {
        const reason = checkItemPlacement(map, tool.type, hover, rotation, tool.kind === 'verplaats' ? tool.id : undefined);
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
  const tent = (tool.kind === 'item' || tool.kind === 'verplaats') && tool.type === 'vistent';
  const t = placedTransform(hover, tent ? dockRotation(map, hover, rotation) ?? rotation : rotation);
  return (
    <group>
      <HexRings cells={content.cells} color={content.color} />
      {(tool.kind === 'item' || tool.kind === 'verplaats') && content.ghost && (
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
  moment?: Moment;
  needs?: Needs | null;
  stockMap?: StadMap;
  forest: ForestView;
  map: StadMap;
  controller: CameraController;
  tool: Tool;
  hover: Hex | null;
  placeRotation: number;
  route: readonly Hex[] | null;
  routeFrom: Hex | null;
  selected: string | null;
  /** Aangetikte lege tegel. */
  tile?: Hex | null;
  /** Spel: licht volgt de echte klok, en de bewoners blijven bij het vuur in plaats van rond te zwerven. */
  autumn?: boolean;
  dayNight?: boolean;
  /** Waar de bewoners slapen (zzz-bubbels). */
  sleepAt?: Hex | null;
  /** Schaduwen uit het rusten (core/tasks.ts), met voorvertoning en geldige plekken. */
  plan?: PlanView;
  /** Waar de bewoners nu aan werken (render/work.ts). */
  work?: WorkTarget | null;
};

export function Scene({ moment, needs, stockMap, autumn, forest, command, finishOrder, map, controller, tool, hover, placeRotation, route, routeFrom, selected, tile, plan, work, dayNight, sleepAt }: SceneProps) {
  const trip = useMemo<TreeTrip | undefined>(() => forest.tree && ({ site: forest.tree.anchor, phase: 'waiting' }), [forest.tree]);
  const picked = selected ? map.items.get(selected) : undefined;
  return (
    <>
      <CameraRig controller={controller} />
      <color attach="background" args={[PALETTE.lucht]} />
      <hemisphereLight name="hemel" args={['#fff8ec', '#5f7f45', 1.35]} />
      {dayNight && <DayNight map={map} />}
      {sleepAt && <Zzz at={sleepAt} height={itemAt(map, sleepAt)?.type === 'kampvuur' ? 0.3 : 0.5} />}
      <Sun controller={controller} />
      <Terrain map={map} />
      <Items autumn={autumn} map={stockMap ?? map} forest={{ ...forest, trip }} />
      <Suspense fallback={null}>
        <Walkers moment={moment} needs={needs} tree={trip} map={map} command={command} finishOrder={finishOrder} work={work} settle={dayNight} />
      </Suspense>
      {plan && <Blueprints map={map} {...plan} />}
      <Preview map={map} tool={tool} hover={hover} rotation={placeRotation} />
      <PathPreview map={map} tool={tool} hover={hover} />
      {picked && <HexRings cells={footprintOf(picked)} color="#ffd35c" />}
      {tile && <HexRings cells={[tile]} color="#ffd35c" />}
      {map.jobs?.map((j) => {
        // PathPreview tekent het geplande pad. Eén gele ring blijft voor de selectie.
        if (j.kind === 'pad') return null;
        const item = j.kind === 'weg' ? itemAt(map, j.at) : undefined;
        return <HexRings key={`${j.kind}:${hexKey(j.at)}:${j.kind === 'knip' ? hexKey(j.to) : ''}`} cells={item ? footprintOf(item) : [j.at]} color="#e0533d" opacity={j.kind === 'knip' ? 0.35 : 0.75} />;
      })}
      {tool.kind === 'padleg' && <HexRings cells={[tool.from]} color="#ffd35c" />}
      {tool.kind === 'knip' && <HexRings cells={[tool.at]} color="#ffd35c" />}
      {tool.kind === 'verplaats' && map.items.get(tool.id) && <HexRings cells={footprintOf(map.items.get(tool.id)!)} color="#ffffff" opacity={0.5} />}
      {route && <RouteDots route={route} />}
      {routeFrom && !route && <HexRings cells={[routeFrom]} color="#ffd35c" />}
      {route && <HexRings cells={route} color="#ffd35c" opacity={0.6} />}
    </>
  );
}

