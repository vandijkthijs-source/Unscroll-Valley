/**
 * Dag en nacht volgens de echte klok (core/day.ts): de zon zakt naar warm oranje en daarna naar
 * koel maanlicht, de lucht wordt donkerblauw en kampvuren gloeien. Slapende bewoners: zzz-bubbels.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

import { darkness, minuteOfDay, sunTimes } from '../core/day';
import { Hex, hexToPoint } from '../core/hex';
import { StadMap } from '../core/map';
import { PALETTE } from './palette';

const DAY = { sun: new THREE.Color('#fff3df'), sky: new THREE.Color('#fff8ec'), ground: new THREE.Color('#5f7f45'), bg: new THREE.Color(PALETTE.lucht) };
const DUSK = { sun: new THREE.Color('#ffa260'), bg: new THREE.Color('#f2b98a') };
const NIGHT = { sun: new THREE.Color('#9db4ff'), sky: new THREE.Color('#7083c0'), ground: new THREE.Color('#1e2a3a'), bg: new THREE.Color('#1b2440') };

/** Hoe donker het nu is; om de paar seconden opnieuw, de rest van de tijd vast. */
function useDarkness() {
  const state = useRef({ night: 0, dusk: 0, at: -Infinity });
  return (time: number) => {
    if (time - state.current.at > 2) {
      const now = new Date();
      Object.assign(state.current, darkness(minuteOfDay(now), sunTimes(now)), { at: time });
    }
    return state.current;
  };
}

export function DayNight({ map }: { map: StadMap }) {
  const { scene } = useThree();
  const read = useDarkness();
  const fires = useMemo(() => [...map.items.values()].filter((i) => i.type === 'kampvuur').slice(0, 3), [map.items]);
  const glow = useRef<(THREE.PointLight | null)[]>([]);
  const bg = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const { night, dusk } = read(clock.elapsedTime);
    const sun = scene.getObjectByName('zon') as THREE.DirectionalLight | undefined;
    const sky = scene.getObjectByName('hemel') as THREE.HemisphereLight | undefined;
    if (sun) {
      sun.intensity = THREE.MathUtils.lerp(2.1, 0.35, night) * (1 - 0.25 * dusk);
      sun.color.copy(DAY.sun).lerp(NIGHT.sun, night).lerp(DUSK.sun, dusk * 0.7);
    }
    if (sky) {
      sky.intensity = THREE.MathUtils.lerp(1.35, 0.55, night);
      sky.color.copy(DAY.sky).lerp(NIGHT.sky, night);
      sky.groundColor.copy(DAY.ground).lerp(NIGHT.ground, night);
    }
    bg.copy(DAY.bg).lerp(NIGHT.bg, night).lerp(DUSK.bg, dusk * 0.5);
    if (scene.background instanceof THREE.Color) scene.background.copy(bg);
    for (const l of glow.current) if (l) l.intensity = night * (2.2 + 0.3 * Math.sin(clock.elapsedTime * 7.3 + l.id));
  });
  return (
    <>
      {fires.map((f, i) => {
        const p = hexToPoint(f.anchor);
        return (
          <pointLight key={f.id} ref={(l) => { glow.current[i] = l; }} position={[p.u, 0.25, -p.v]} color="#ff9a3c" intensity={0} distance={2.6} decay={1.6} />
        );
      })}
    </>
  );
}

function zTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(255,255,255,0.95)';
  g.beginPath();
  g.arc(32, 32, 28, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#3f4a78';
  g.font = 'bold 40px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('z', 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Drie z'jes die om de beurt opstijgen en vervagen boven een slaapplek. */
export function Zzz({ at, height = 0.42 }: { at: Hex; height?: number }) {
  const texture = useMemo(() => (typeof document === 'undefined' ? null : zTexture()), []);
  useEffect(() => () => texture?.dispose(), [texture]);
  const sprites = useRef<(THREE.Sprite | null)[]>([]);
  const p = hexToPoint(at);
  useFrame(({ clock }) => {
    sprites.current.forEach((s, i) => {
      if (!s) return;
      const t = (clock.elapsedTime * 0.45 + i / 3) % 1;
      s.position.set(0.06 * Math.sin(t * 5 + i), t * 0.32, 0);
      const size = 0.07 + 0.07 * t;
      s.scale.set(size, size, 1);
      (s.material as THREE.SpriteMaterial).opacity = Math.min(1, t * 4) * (1 - t);
    });
  });
  if (!texture) return null;
  return (
    <group position={[p.u + 0.08, height, -p.v]}>
      {[0, 1, 2].map((i) => (
        <sprite key={i} ref={(s) => { sprites.current[i] = s; }}>
          <spriteMaterial map={texture} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}
