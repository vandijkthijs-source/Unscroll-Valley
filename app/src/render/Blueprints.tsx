/**
 * Schaduwen op de kaart, in één stijl:
 *   vaste schaduw     lichte klei + ring in de kleur van de taak (nummer: ui/BlueprintBadges.tsx);
 *   voorvertoning     heldere klei + witte ring, of rood als het hier niet kan;
 *   geldige plekken   zachte witte ringen zolang je een gereedschap hebt gekozen;
 *   paden             een doorschijnend zandpad dat aansluit op echte paden en padschaduwen.
 */
import { Suspense, useMemo } from 'react';
import * as THREE from 'three';

import { ITEMS, ItemTypeId } from '../core/catalog';
import { DIRS, Hex, dirAngle, hex, hexKey, hexToPoint, neighbor } from '../core/hex';
import { StadMap, cellAt } from '../core/map';
import { Blueprint } from '../core/tasks';
import { ModelName } from './models.generated';
import { placedTransform, useModel } from './models';
import { HexRings } from './Terrain';

export const RING_COLORS = { kappen: '#f08a3c', pad: '#e3b877', verkennen: '#fffbe8', grond: '#d8f0b0', bouwen: '#ffd35c', planten: '#b6e07a' } as const;
const PREVIEW = '#ffffff';
const INVALID = '#e0533d';
const SELECTED = '#ffd35c';

export type PlanView = Omit<Props, 'map'>;

type Props = {
  map: StadMap;
  blueprints: readonly Blueprint[];
  pending?: readonly { bp: Blueprint; reason: string | null }[];
  selected?: string | null;
  spots?: readonly Hex[];
};

export function Blueprints({ map, blueprints, pending = [], selected, spots = [] }: Props) {
  // paden sluiten aan op echte paden en op andere padschaduwen
  const pads = useMemo(() => {
    const keys = new Set<string>();
    for (const b of [...blueprints, ...pending.map((p) => p.bp)]) if (b.kind === 'pad') keys.add(hexKey(hex(b.q, b.r)));
    return keys;
  }, [blueprints, pending]);
  const linked = (h: Hex) => pads.has(hexKey(h)) || !!cellAt(map, h)?.path;

  return (
    <group>
      {spots.length > 0 && <HexRings cells={spots} color="#ffffff" opacity={0.28} height={0.02} />}
      {blueprints.map((bp) => (
        <Shadow key={bp.id} bp={bp} ring={bp.id === selected ? SELECTED : RING_COLORS[bp.kind]} strength={bp.id === selected ? 0.7 : 0.5} linked={linked} />
      ))}
      {pending.map(({ bp, reason }) => (
        <Shadow key={`p${bp.q},${bp.r}`} bp={bp} ring={reason ? INVALID : PREVIEW} strength={0.75} invalid={!!reason} linked={linked} />
      ))}
    </group>
  );
}

function Shadow({ bp, ring, strength, invalid, linked }: { bp: Blueprint; ring: string; strength: number; invalid?: boolean; linked: (h: Hex) => boolean }) {
  const at = hex(bp.q, bp.r);
  // een begonnen bouwplek staat al echt op de kaart
  const model = (bp.kind === 'bouwen' && !bp.site) || bp.kind === 'planten' ? bp.type : undefined;
  const t = placedTransform(at, bp.rotation);
  return (
    <group>
      <HexRings cells={[at]} color={ring} opacity={0.9} />
      {bp.kind === 'grond' && <GroundShade at={at} water={bp.ground === 'water'} strength={strength} />}
      {bp.kind === 'pad' && <PathShade at={at} links={DIRS.filter((d) => linked(neighbor(at, d)))} strength={strength} />}
      {model && (
        <Suspense fallback={null}>
          <group position={t.position} rotation={t.rotation}>
            <Shade type={model} strength={strength} invalid={invalid} />
          </group>
        </Suspense>
      )}
    </group>
  );
}

/** Materialen per sterkte, gedeeld tussen alle schaduwen. */
const clays = new Map<string, THREE.Material>();
function clay(strength: number, invalid?: boolean, color = '#fff6e2') {
  const key = `${color}:${strength}:${invalid ? 1 : 0}`;
  let m = clays.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color: invalid ? '#f2a08f' : color, transparent: true, opacity: strength, depthWrite: false });
    clays.set(key, m);
  }
  return m;
}

/** Een schaduw: het model in lichte, doorschijnende klei, zodat hij duidelijk nog niet echt is. */
function Shade({ type, strength, invalid }: { type: ItemTypeId; strength: number; invalid?: boolean }) {
  const gltf = useModel(ITEMS[type].model as ModelName);
  const obj = useMemo(() => {
    const o = gltf.scene.clone(true);
    const material = clay(strength, invalid);
    o.traverse((c) => {
      const mesh = c as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.material = material;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
    });
    return o;
  }, [gltf, strength, invalid]);
  return (
    <group scale={ITEMS[type].scale ?? 1}>
      <primitive object={obj} />
    </group>
  );
}

const DISC = new THREE.CircleGeometry(0.17, 24).rotateX(-Math.PI / 2);
const STRIP = new THREE.PlaneGeometry(0.5, 0.3).rotateX(-Math.PI / 2).translate(0.25, 0, 0);

/** Een padschaduw: zandkleurig en doorschijnend, met armpjes naar aansluitende paden. */
function PathShade({ at, links, strength }: { at: Hex; links: readonly number[]; strength: number }) {
  const p = hexToPoint(at);
  const material = clay(strength * 0.9, false, '#e2bd7c');
  return (
    <group position={[p.u, 0.045, -p.v]}>
      <mesh geometry={DISC} material={material} renderOrder={9} />
      {links.map((d) => (
        <mesh key={d} geometry={STRIP} material={material} rotation={[0, dirAngle(d), 0]} renderOrder={9} />
      ))}
    </group>
  );
}

const TILE = new THREE.CircleGeometry(0.5, 6).rotateX(-Math.PI / 2);

/** Een grondschaduw: een doorschijnende tegel gras of water. */
function GroundShade({ at, water, strength }: { at: Hex; water: boolean; strength: number }) {
  const p = hexToPoint(at);
  return <mesh geometry={TILE} material={clay(strength * 0.8, false, water ? '#6cc3d8' : '#9fd36a')} position={[p.u, 0.05, -p.v]} renderOrder={9} />;
}
