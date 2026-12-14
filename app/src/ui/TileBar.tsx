/**
 * Balkje bij een aangetikte lege tegel: pad aanleggen, verlengen, knippen of weghalen; afgraven of dempen.
 * Volgt de tegel over het scherm, net als het balkje bij een item (ui/SelectionBar.tsx).
 */
import { useCallback, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Hex, hexToPoint } from '../core/hex';
import { StadMap, cellAt } from '../core/map';
import { CameraController } from '../render/camera';
import { ENERGIE, formatTime, tileCost } from '../state/energy';
import type { TileChange } from '../state/sandbox';
import { UI } from './theme';

/** Tegel veranderen, of (spel) een pad aanleggen, verlengen of een verbinding knippen. */
export type TileAction = TileChange | 'nieuwpad' | 'verder' | 'knip';

const ACTIONS: Record<TileAction, { glyph: string; label: string }> = {
  pad: { glyph: '🗑', label: 'Weg' },
  water: { glyph: '💧', label: 'Afgraven' },
  gras: { glyph: '🌱', label: 'Dempen' },
  nieuwpad: { glyph: '🛤', label: 'Pad aanleggen' },
  verder: { glyph: '🛤', label: 'Verder' },
  knip: { glyph: '✂', label: 'Knippen' },
};

/** Wat er met deze tegel kan: een pad eerst weg, dan pas afgraven. */
export function tileChanges(map: StadMap, at: Hex, paths = false): TileAction[] {
  const cell = cellAt(map, at);
  if (!cell) return [];
  if (cell.path) return paths ? ['verder', 'knip', 'pad'] : ['pad'];
  // een geplande padtegel: daar kun je al vanaf verder plannen
  if (paths && map.jobs?.some((j) => j.kind === 'pad' && j.at.q === at.q && j.at.r === at.r)) return ['verder'];
  // in het spel blijft water water: je steekt het over met een brug
  if (cell.terrain.kind === 'water') return paths ? [] : ['gras'];
  return paths ? ['nieuwpad', 'water'] : ['water'];
}

/** Prijs van een actie (minuten focustijd); verlengen en knippen kosten zelf niets. */
export function actionCost(action: TileAction): number {
  if (action === 'nieuwpad') return ENERGIE.pad;
  if (action === 'verder' || action === 'knip') return 0;
  return tileCost(action);
}

type Props = {
  controller: CameraController;
  map: StadMap;
  tile: Hex | null | undefined;
  /** Spel: met prijs. Zonder: bouwlab, gratis. */
  priced?: boolean;
  onChange: (action: TileAction) => void;
  /** Zoveel pixels onderin vallen achter een paneel: daar komt het balkje niet. */
  safeBottom?: number;
};

const WIDTH = 330;

export function TileBar({ controller, map, tile, priced, onChange, safeBottom = 0 }: Props) {
  const subscribe = useCallback((fn: () => void) => controller.onChange(fn), [controller]);
  const pos = useSyncExternalStore(subscribe, () => {
    if (!tile) return '';
    const c = hexToPoint(tile);
    const p = controller.project(c.u, c.v, 0);
    return `${Math.round(p.x)},${Math.round(p.y)}`;
  });
  const changes = tile ? tileChanges(map, tile, priced) : [];
  if (!tile || !pos || !changes.length) return null;
  const [x, y] = pos.split(',').map(Number);
  const left = Math.min(Math.max(8, x - WIDTH / 2), controller.width - WIDTH - 8);
  // onder de tegel; past dat niet boven het paneel, dan erboven
  const below = y + 0.42 * controller.zoom;
  const top = below + 56 > controller.height - safeBottom ? Math.max(8, y - 0.42 * controller.zoom - 56) : below;
  return (
    <View style={[styles.wrap, { left, top, width: WIDTH }]}>
      <View style={styles.bar}>
      {changes.map((c) => (
        <Pressable
          key={c}
          accessibilityRole="button"
          accessibilityLabel={priced && actionCost(c) ? `${ACTIONS[c].label} voor ${formatTime(actionCost(c))} focustijd` : ACTIONS[c].label}
          onPress={() => onChange(c)}
          style={({ pressed }) => [styles.pill, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.glyph}>{ACTIONS[c].glyph}</Text>
          <Text style={styles.label} numberOfLines={1}>{ACTIONS[c].label}</Text>
          {priced && actionCost(c) > 0 && <Text style={styles.cost} numberOfLines={1}>{formatTime(actionCost(c))}</Text>}
        </Pressable>
      ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 26,
    backgroundColor: UI.paper,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 5,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 11,
    borderRadius: 20,
    backgroundColor: UI.paperDim,
  },
  glyph: { fontSize: 16 },
  label: { color: UI.ink, fontWeight: '700', fontSize: 14 },
  cost: { color: UI.accent, fontWeight: '800', fontSize: 13 },
});

/** Balk onderin zolang je een pad aanlegt of knipt: wat je doet, en stoppen. */
export function ModeBar({ tool, bottom, onDone }: { tool: { kind: string }; bottom: number; onDone: () => void }) {
  if (tool.kind !== 'padleg' && tool.kind !== 'knip') return null;
  const laying = tool.kind === 'padleg';
  return (
    <View style={[modeStyles.mode, { bottom }]}>
      <Text style={modeStyles.modeText} numberOfLines={2}>
        {laying ? `🛤 Tik waar het pad heen moet, of een deur · ${formatTime(ENERGIE.pad)} per tegel` : '✂ Tik de buurtegel aan om los te knippen'}
      </Text>
      <Pressable accessibilityRole="button" onPress={onDone} style={({ pressed }) => [modeStyles.modeDone, pressed && { opacity: 0.6 }]}>
        <Text style={modeStyles.modeDoneLabel}>Annuleer</Text>
      </Pressable>
    </View>
  );
}

const modeStyles = StyleSheet.create({
  mode: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12, maxWidth: 520,
    paddingLeft: 18, paddingRight: 6, paddingVertical: 6, borderRadius: 26, backgroundColor: UI.paper,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, elevation: 5,
  },
  modeText: { flexShrink: 1, color: UI.ink, fontWeight: '700', fontSize: 14 },
  modeDone: { height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: UI.accent, alignItems: 'center', justifyContent: 'center' },
  modeDoneLabel: { color: UI.paper, fontWeight: '800', fontSize: 14 },
});
