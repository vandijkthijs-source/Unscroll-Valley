import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as T from 'three';
import { hexToPoint } from '../core/hex';
import type { Placed } from '../core/map';
import type { Story, Village, villageSites } from '../core/village';
import { campSeats } from './orders';

type XYZ = [number, number, number];
function Part({ at, size, color, round }: { at: XYZ; size: XYZ; color: string; round?: boolean }) {
  return <mesh position={at} scale={size}>
    {round ? <sphereGeometry args={[.5, 10, 7]} /> : <boxGeometry />}
    <meshStandardMaterial color={color} />
  </mesh>;
}
function point(item: Placed): XYZ {
  const { u, v } = hexToPoint(item.anchor);
  return [u, 0, -v];
}
function Garden({ planting }: { planting: boolean }) {
  const bed = useRef<T.Group>(null);
  const elapsed = useRef(0);
  useFrame((_, dt) => {
    elapsed.current += dt;
    bed.current?.children.forEach((flower, i) => {
      flower.scale.setScalar(planting ? T.MathUtils.smoothstep(elapsed.current, 3 + i * .6, 4 + i * .6) : 1);
    });
  });
  return <group ref={bed}>
    {['#ffcc39','#f47787','#fff9ec','#f47787','#ffcc39'].map((color, i) =>
      <group key={i} position={[-.37 + i * .06,0,.35 + (i % 2) * .05]}>
        <Part at={[0,.038,0]} size={[.012,.076,.012]} color="#548344" />
        <Part at={[0,.08,0]} size={[.06,.044,.06]} color={color} round />
      </group>)}
  </group>;
}
function Cradle() {
  const cradle = useRef<T.Group>(null);
  useFrame(({ clock }) => { if (cradle.current) cradle.current.rotation.z = .08 * Math.sin(clock.elapsedTime * 2); });
  return <group ref={cradle} position={[.18,.065,.41]}>
    <Part at={[0,0,0]} size={[.23,.09,.14]} color="#9d593c" round />
    <Part at={[0,.035,0]} size={[.21,.04,.12]} color="#fff4d8" round />
    <Part at={[-.058,.066,0]} size={[.077,.077,.077]} color="#ffcb9c" round />
    <Part at={[.026,.061,0]} size={[.121,.072,.097]} color="#7ab7aa" round />
  </group>;
}
function Moment({ story }: { story: Story }) {
  const group = useRef<T.Group>(null);
  const time = useRef(0);
  useFrame((_, dt) => {
    const t = time.current += dt;
    if (!group.current) return;
    group.current.children.forEach((obj, i) => {
      const phase = (t * .45 + i * .173) % 1;
      if (story === 'party') {
        obj.position.set(Math.sin(i * 5) * .55, .88 - phase * .8, Math.cos(i * 5) * .55);
        obj.rotation.set(i, t * 3, t + i);
      } else {
        obj.position.y = .55 + .045 * Math.sin(t * 3 + i);
        obj.rotation.y = Math.sin(t * 2) * .45;
        if (story === 'bread') obj.position.x = (i ? 1 : -1) * (.08 + .32 * phase);
      }
    });
  });
  return <group ref={group}>
    {story === 'party' && Array.from({ length: 22 }, (_, i) =>
      <Part key={i} at={[0,0,0]} size={[.046,.026,.008]} color={['#ffc337','#df5471','#40bdb4'][i % 3]} />)}
    {story === 'fish' && <group>
      <Part at={[0,0,0]} size={[.46,.19,.14]} color="#61b2c4" round />
      <Part at={[-.23,0,0]} size={[.13,.17,.035]} color="#348699" round />
      <Part at={[.14,.026,.052]} size={[.03,.03,.03]} color="#212734" round />
    </group>}
    {story === 'bread' && [0,1].map(i => <Part key={i} at={[0,0,.1]} size={[.2,.1,.11]} color="#df923c" round />)}
  </group>;
}
export function VillageScene({ sites: { fire, home, stall }, life, story }: {
  sites: ReturnType<typeof villageSites>; life?: Village; story?: Story;
}) {
  const seats = useMemo(() => fire ? campSeats(fire.anchor, fire.rotation).slice(0, 2) : [], [fire]);
  return <>
    {home && <group position={point(home)} rotation-y={home.rotation * Math.PI / 3}>
      {life?.flowers && <Garden planting={story === 'flowers'} />}
      {life?.baby && <Cradle />}
    </group>}
    {fire && <group position={point(fire)}>
      {story === 'party' && <Moment story={story} />}
    </group>}
    {story === 'supper' && seats.map(s => <group key={s.key} position={s.feet} rotation-y={s.yaw}>
      <Part at={[0,.142,.094]} size={[.105,.056,.105]} color="#ffe9c2" round />
      <Part at={[0,.161,.094]} size={[.085,.035,.085]} color="#944478" round />
    </group>)}
    {stall && (story === 'fish' || story === 'bread') && <group position={point(stall)}><Moment key={story} story={story} /></group>}
  </>;
}
