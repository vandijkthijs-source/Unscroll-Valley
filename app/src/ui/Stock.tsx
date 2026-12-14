/**
 * Voorraad in beeld:
 *   StockBadges   boven een aangetikt vuur of houtstapel hoe vol hij is (rood als hij vol zit);
 *   StockSummary  rechtsboven een klein overzicht: hout (met wat er past) en bewoners.
 * De regels staan in core/tasks.ts (BALANS.opslag, fill, capacity).
 */
import { useCallback, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { hexToPoint } from '../core/hex';
import { StadMap } from '../core/map';
import { fill, storage, villagers } from '../core/tasks';
import { CameraController } from '../render/camera';
import { UI } from './theme';
import { formatTime } from '../state/energy';

/** `only`: alleen boven dit item (wat je aantikte); zonder selectie niets. */
export function StockBadges({ controller, map, wood, only }: { controller: CameraController; map: StadMap; wood: number; only: string | null }) {
  const spots = storage(map)
    .filter((s) => s.id === only)
    .map((s) => map.items.get(s.id)!);
  const key = spots.map((i) => `${i.anchor.q},${i.anchor.r}`).join(';');
  const subscribe = useCallback((fn: () => void) => controller.onChange(fn), [controller]);
  const positions = useSyncExternalStore(subscribe, () =>
    key
      .split(';')
      .filter(Boolean)
      .map((s) => {
        const [q, r] = s.split(',').map(Number);
        const p = hexToPoint({ q, r });
        const xy = controller.project(p.u, p.v, 0.5);
        return `${Math.round(xy.x)},${Math.round(xy.y)}`;
      })
      .join(';'),
  );
  const xy = positions ? positions.split(';').map((s) => s.split(',').map(Number)) : [];
  const amounts = fill(map, wood);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {spots.map((item, i) => {
        const at = xy[i];
        const f = amounts.get(item.id);
        if (!at || !f) return null;
        const full = f.wood >= f.cap;
        return (
          <View key={item.id} style={[styles.badge, { left: at[0] - 26, top: at[1] - 40 }, full && styles.full]}>
            <Text style={[styles.badgeText, full && { color: UI.paper }]}>
              {f.wood}/{f.cap}
            </Text>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${(f.wood / f.cap) * 100}%` }, full && { backgroundColor: UI.paper }]} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function StockSummary({ map, energy, food, top }: { map: StadMap; energy: number; food?: number; top: number }) {
  const fish = [...map.items.values()].reduce((sum, item) => sum + (item.food?.vis ?? 0), 0);
  return (
    <View pointerEvents="none" style={[styles.summary, { top }]}>
      <View style={styles.row}>
        <Text style={styles.glyph}>⏳</Text>
        <Text style={styles.value}>{formatTime(energy)}</Text>
        <View style={styles.sep} />
        <Text style={styles.glyph}>👥</Text>
        <Text style={styles.value}>{villagers(map)}</Text>
        {food !== undefined && <>
          <View style={styles.sep} />
          <Text style={styles.value}>🫐 {Math.floor(food)}</Text>
        </>}
        {fish > 0 && <>
          <View style={styles.sep} />
          <Text style={styles.value}>🐟 {fish}</Text>
        </>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: 'absolute',
    width: 52,
    alignItems: 'center',
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(251, 245, 233, 0.95)',
    shadowColor: '#3f2e22',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  full: { backgroundColor: UI.danger },
  badgeText: { color: UI.ink, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
  bar: { width: 38, height: 3, borderRadius: 2, backgroundColor: UI.line, marginTop: 2, overflow: 'hidden' },
  barFill: { height: 3, backgroundColor: UI.gold },
  summary: { position: 'absolute', right: 12, gap: 6, alignItems: 'flex-end' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: 'rgba(251, 245, 233, 0.95)',
    shadowColor: '#3f2e22',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sep: { width: 1, height: 16, backgroundColor: UI.line, marginHorizontal: 6 },
  icon: { width: 20, height: 20 },
  glyph: { fontSize: 14 },
  value: { color: UI.ink, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  cap: { color: UI.inkSoft, fontSize: 12, fontWeight: '700' },
});
