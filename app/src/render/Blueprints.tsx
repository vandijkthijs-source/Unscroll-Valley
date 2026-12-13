/**
 * Schaduwen op de kaart: doorzichtige gebouwen en bomen die nog gebouwd of geplant worden,
 * en ringen voor kappen en verkennen. De nummers erboven tekent ui/BlueprintBadges.tsx.
 */
import { Suspense } from 'react';

import { hex } from '../core/hex';
import { Blueprint } from '../core/tasks';
import { ItemModel, placedTransform } from './models';
import { HexRings } from './Terrain';

export const RING_COLORS = { kappen: '#f08a3c', verkennen: '#fffbe8', bouwen: '#ffd35c', planten: '#b6e07a' } as const;

export function Blueprints({ blueprints }: { blueprints: readonly Blueprint[] }) {
  return (
    <group>
      {blueprints.map((bp) => {
        const at = hex(bp.q, bp.r);
        // een begonnen bouwplek staat al echt op de kaart
        const ghost = (bp.kind === 'bouwen' && !bp.site) || bp.kind === 'planten';
        const t = placedTransform(at, bp.rotation);
        return (
          <group key={bp.id}>
            <HexRings cells={[at]} color={RING_COLORS[bp.kind]} opacity={0.75} />
            {ghost && bp.type && (
              <Suspense fallback={null}>
                <group position={t.position} rotation={t.rotation}>
                  <ItemModel type={bp.type} ghost />
                </group>
              </Suspense>
            )}
          </group>
        );
      })}
    </group>
  );
}
