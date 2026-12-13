import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

import { Hex, hexToPoint } from '../core/hex';
import { StadMap } from '../core/map';
import { PALETTE } from './palette';
import { MeshData, buildTerrain } from './terrainGeometry';

function toGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.color, 3));
  g.computeBoundingSphere();
  return g;
}

export function Terrain({ map }: { map: StadMap }) {
  // elke bewerking levert een nieuwe kaart op; anders blijft de geometrie staan
  const geometry = useMemo(() => {
    const { land, water } = buildTerrain(map);
    return { land: toGeometry(land), water: toGeometry(water) };
  }, [map]);

  useEffect(
    () => () => {
      geometry.land.dispose();
      geometry.water.dispose();
    },
    [geometry],
  );

  const waterMat = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    // heel zacht glinsteren van het water
    const m = waterMat.current;
    if (m) m.emissiveIntensity = 0.06 + 0.03 * Math.sin(clock.elapsedTime * 1.3);
  });

  return (
    <group>
      <mesh geometry={geometry.land} receiveShadow castShadow>
        <meshLambertMaterial vertexColors />
      </mesh>
      <mesh geometry={geometry.water} receiveShadow>
        <meshStandardMaterial
          ref={waterMat}
          vertexColors
          roughness={0.35}
          metalness={0}
          emissive={PALETTE.beek2}
          emissiveIntensity={0.06}
        />
      </mesh>
    </group>
  );
}

/** Platte ring om een hex, net boven de grond. */
function ringGeometry(inner: number, outer: number): THREE.BufferGeometry {
  const R = 1 / Math.sqrt(3);
  const pos: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a0 = (i * Math.PI) / 3;
    const a1 = ((i + 1) * Math.PI) / 3;
    const p = (a: number, s: number) => [Math.cos(a) * R * s, 0, -Math.sin(a) * R * s];
    const [i0, i1, o0, o1] = [p(a0, inner), p(a1, inner), p(a0, outer), p(a1, outer)];
    pos.push(...o0, ...o1, ...i1, ...o0, ...i1, ...i0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const RING = ringGeometry(0.8, 0.97);
const DOT = new THREE.CircleGeometry(0.11, 16).rotateX(-Math.PI / 2);

export function HexRings({ cells, color, height = 0.03, opacity = 0.9 }: { cells: readonly Hex[]; color: string; height?: number; opacity?: number }) {
  return (
    <group>
      {cells.map((h) => {
        const p = hexToPoint(h);
        return (
          <mesh key={`${h.q},${h.r}`} geometry={RING} position={[p.u, height, -p.v]} renderOrder={10}>
            <meshBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        );
      })}
    </group>
  );
}

export function RouteDots({ route }: { route: readonly Hex[] }) {
  return (
    <group>
      {route.map((h, i) => {
        const p = hexToPoint(h);
        return (
          <mesh key={`${h.q},${h.r},${i}`} geometry={DOT} position={[p.u, 0.25, -p.v]} renderOrder={11}>
            <meshBasicMaterial color="#fff4c2" transparent opacity={0.95} depthTest={false} />
          </mesh>
        );
      })}
    </group>
  );
}
