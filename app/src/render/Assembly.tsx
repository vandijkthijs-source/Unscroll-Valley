import { useFrame } from '@react-three/fiber';
import { type ReactNode, useLayoutEffect, useRef } from 'react';
import * as T from 'three';
import { ITEMS } from '../core/catalog';
import type { Placed } from '../core/map';
import { finishAssembly } from './buildPreview';

const smooth = T.MathUtils.smoothstep;
const corners = [[-.32, -.32], [.32, -.32], [.32, .32], [-.32, .32]];

// De steiger staat op dezelfde tegel en verdwijnt zodra het dak klaar is.
function Scaffold() {
  return <>{corners.map(([x,z], i) => <group key={i}>
    <mesh position={[x,.5,z]} scale={[.028,1,.028]}>
      <boxGeometry /><meshStandardMaterial color="#87512f" />
    </mesh>
    {z > 0 && [.33,.68].map(y => <mesh key={y} position={[x,y,0]} scale={[.055,.024,.72]}>
      <boxGeometry /><meshStandardMaterial color="#d39a55" />
    </mesh>)}
  </group>)}</>;
}

export function Assembly({ run, children }: { run: Placed; children: ReactNode }) {
  const root = useRef<T.Group>(null);
  const frame = useRef<T.Group>(null);
  const field = run.type === 'graanakker';
  const rock = run.type === 'zwerfkeien';
  const plant = ITEMS[run.type].category === 'natuur' && !field && !rock;
  const scaffold = ITEMS[run.type].yard;
  const elapsed = useRef(0);
  const plane = useRef(new T.Plane(new T.Vector3(0,-1,0), 0));
  const height = useRef(1);

  useLayoutEffect(() => {
    elapsed.current = 0;
    const group = root.current!;
    if (plant || rock) return;
    const bounds = new T.Box3().setFromObject(group);
    height.current = Math.max(.05, bounds.max.y);
    // Alleen de tijdelijke kopieën knippen, ook in de schaduwpass.
    const copies = new Map<T.Material, T.Material>();
    const restore: (() => void)[] = [];
    function temporary(m: T.Material) {
      let copy = copies.get(m);
      if (!copy) {
        copy = m.clone();
        copy.clippingPlanes = [plane.current];
        copy.clipShadows = true;
        copies.set(m, copy);
      }
      return copy;
    }
    group.traverse(child => {
      const node = child as T.Mesh;
      if (!node.isMesh) return;
      const src = node.material;
      node.material = Array.isArray(src) ? src.map(temporary) : temporary(src);
      restore.push(() => { node.material = src; });
    });
    return () => {
      restore.forEach(fn => fn());
      copies.forEach(m => m.dispose());
    };
  }, [run, plant, rock]);

  useFrame((_, dt) => {
    const group = root.current!;
    const duration = scaffold ? 4.8 : rock ? 1.2 : 2.4;
    const t = elapsed.current = Math.min(1, elapsed.current + Math.min(dt,.1) / duration);
    if (plant) {
      const w = .06 + .94 * smooth(t, .14, 1);
      group.scale.set(w, .01 + .99 * smooth(t, 0, .86) + .08 * Math.sin(Math.PI * smooth(t,.6,1)), w);
    } else if (rock) {
      group.scale.setScalar(.05 + .95 * smooth(t,0,.42));
      group.position.y = .32 * (1 - smooth(t,0,.58)) + .05 * Math.sin(Math.PI * smooth(t,.58,.9));
    } else {
      const p = smooth(t,0,.94);
      const steps = scaffold ? 5 : 3;
      const level = Math.floor(p * steps);
      const rise = (level + smooth(p * steps - level, 0, .82)) / steps;
      plane.current.constant = rise * (height.current + .04);
      if (frame.current) {
        frame.current.scale.y = .001 + height.current * .82 * smooth(t,0,.32) * (1 - smooth(t,.78,1));
        frame.current.visible = t < .99;
      }
    }
    if (t === 1) finishAssembly(run);
  });

  return <>
    <group ref={root}>{children}</group>
    {scaffold && <group ref={frame}><Scaffold /></group>}
  </>;
}
