/**
 * Paden plannen en knippen duidelijk maken: geplande padtegels (klussen) en de lijn naar je
 * cursor of vinger als doorzichtig pad, met bochten en aansluitingen zoals ze straks liggen.
 * Bij knippen kleuren de verbindingen die je kunt doorknippen rood; de aangewezen fel.
 */
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

import { connects } from '../core/autotile';
import { DIRS, Hex, hexKey, neighbor, opposite } from '../core/hex';
import { Job, plannedPaths } from '../core/jobs';
import { StadMap } from '../core/map';
import { Tool, pathPlan } from '../state/sandbox';
import { buildPathGhost } from './terrainGeometry';

const ghost = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const CUT = '#e0533d';
const CUT_SOFT = '#f0a08f';

export function PathPreview({ map, tool, hover }: { map: StadMap; tool: Tool; hover: Hex | null }) {
  const geometry = useMemo(() => {
    let cells: { h: Hex; mask?: number; tint?: string }[] = [];
    let base = map;
    if (tool.kind === 'knip') {
      for (const d of DIRS) {
        if (!connects(map, tool.at, d)) continue;
        const n = neighbor(tool.at, d);
        const tint = hover && hexKey(hover) === hexKey(n) ? CUT : CUT_SOFT;
        cells.push({ h: tool.at, mask: 1 << d, tint }, { h: n, mask: 1 << opposite(d), tint });
      }
    } else {
      // geplande knipklussen: rood tot de bewoners klaar zijn
      for (const j of map.jobs ?? []) {
        if (j.kind !== 'knip') continue;
        for (const d of DIRS) {
          if (hexKey(neighbor(j.at, d)) !== hexKey(j.to) || !connects(map, j.at, d)) continue;
          cells.push({ h: j.at, mask: 1 << d, tint: CUT }, { h: j.to, mask: 1 << opposite(d), tint: CUT });
        }
      }
      // de lijn naar de cursor telt mee als (nog niet betaalde) klussen
      const extra: Job[] = [];
      if (tool.kind === 'padleg' && hover) {
        const plan = pathPlan(map, tool.from, hover);
        if ('tiles' in plan) {
          plan.tiles.forEach((h, i) => extra.push({ kind: 'pad', at: h, from: i ? plan.tiles[i - 1] : tool.from }));
          if (plan.door) extra.push({ kind: 'pad', at: plan.tiles[plan.tiles.length - 1] ?? tool.from, to: plan.door });
        }
      }
      const planned = plannedPaths(map, extra);
      base = planned.map;
      cells = [...cells, ...planned.cells];
    }
    if (!cells.length) return null;
    const data = buildPathGhost(base, cells);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
    return g;
  }, [map, tool, hover]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  if (!geometry) return null;
  return <mesh geometry={geometry} material={ghost} position={[0, 0.004, 0]} renderOrder={2} />;
}
