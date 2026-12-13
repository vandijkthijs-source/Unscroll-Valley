/**
 * Nummertjes boven de schaduwen: de volgorde in de wachtrij, wat het is, en hoe ver het werk is.
 * Getekend als gewone schermknopjes boven de kaart (scherp en zonder 3D-tekst).
 */
import { useCallback, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { hexToPoint } from '../core/hex';
import { Blueprint, TASKS, costOf } from '../core/tasks';
import { CameraController } from '../render/camera';
import { UI } from './theme';

type Props = {
  controller: CameraController;
  blueprints: readonly Blueprint[];
  /** Schaduwen waar nu een ploeg aan werkt. */
  active?: readonly (string | null)[];
  /** Schaduwen die de gekozen rusttijd af krijgt. */
  finishing?: ReadonlySet<string>;
};

export function BlueprintBadges({ controller, blueprints, active = [], finishing }: Props) {
  const subscribe = useCallback((fn: () => void) => controller.onChange(fn), [controller]);
  const key = blueprints.map((b) => `${b.q},${b.r}`).join(';');
  const positions = useSyncExternalStore(subscribe, () =>
    key
      .split(';')
      .filter(Boolean)
      .map((s) => {
        const [q, r] = s.split(',').map(Number);
        const p = hexToPoint({ q, r });
        const xy = controller.project(p.u, p.v, 0.42);
        return `${Math.round(xy.x)},${Math.round(xy.y)}`;
      })
      .join(';'),
  );
  const xy = positions ? positions.split(';').map((s) => s.split(',').map(Number)) : [];
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {blueprints.map((bp, i) => {
        const at = xy[i];
        if (!at) return null;
        const working = active.includes(bp.id);
        const done = bp.done / Math.max(1, costOf(bp).work);
        const ok = finishing?.has(bp.id);
        return (
          <View key={bp.id} style={[styles.badge, { left: at[0] - 22, top: at[1] - 34 }, working && styles.working, ok && styles.ok]}>
            <Text style={styles.number}>{i + 1}</Text>
            <Text style={styles.glyph}>{working ? '⚒' : TASKS[bp.kind].glyph}</Text>
            {done > 0 && (
              <View style={styles.bar}>
                <View style={[styles.fill, { width: `${Math.min(1, done) * 100}%` }]} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    width: 44,
    height: 26,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: 'rgba(251, 245, 233, 0.94)',
    borderWidth: 2,
    borderColor: UI.line,
    shadowColor: '#3f2e22',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  working: { borderColor: UI.gold },
  ok: { borderColor: UI.accent },
  number: { color: UI.ink, fontWeight: '900', fontSize: 13 },
  glyph: { fontSize: 12 },
  bar: { position: 'absolute', left: 6, right: 6, bottom: -6, height: 4, borderRadius: 2, backgroundColor: UI.line, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: UI.gold },
});
