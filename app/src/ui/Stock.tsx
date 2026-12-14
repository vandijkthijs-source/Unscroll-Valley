/**
 * Voorraad in beeld:
 *   StockBadges   boven een aangetikt vuur of houtstapel hoe vol hij is (rood als hij vol zit);
 *   StockSummary  rechtsboven een klein overzicht: eten en tekorten per bewoner.
 * De regels staan in core/tasks.ts (BALANS.opslag, fill, capacity).
 */
import { type ReactNode, useCallback, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { type Needs, needsFood, warmthState } from '../core/needs';
import { hexToPoint } from '../core/hex';
import { StadMap } from '../core/map';
import { fill, storage } from '../core/tasks';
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

export function StockSummary({ map, energy, needs, top, children }: {
  children?: ReactNode; map: StadMap; energy: number; needs?: Needs | null; top: number;
}) {
  let grain = 0, bread = 0, fish = 0;
  for (const item of map.items.values()) {
    grain += item.food?.graan ?? 0;
    bread += Math.floor(item.food?.brood ?? 0);
    fish += Math.floor(item.food?.vis ?? 0);
  }
  const stock = needs && { ...needs, bread, fish };
  const empty = !!needs && bread + fish === 0;
  const hungry = stock?.people.filter(p => needsFood(p, stock)) ?? [];
  const cold = stock?.people.filter(p => warmthState(p).level !== 'goed') ?? [];
  return (
    <View pointerEvents="none" style={[styles.summary, { top }]}>
      <View style={styles.row}>
        <Text style={styles.value}>⏳ {formatTime(energy)}</Text>
        <Text style={styles.value}>👥 {needs?.people.length ?? 2}</Text>
        <View style={styles.sep} />
        {needs && <View style={[styles.food, empty && styles.empty]} accessibilityLabel={empty ? 'Geen eten' : undefined}>
          <Text style={styles.value}>🌾 {grain}</Text>
          <Text style={styles.value}>🍞 {bread}</Text>
          <Text style={styles.value}>🐟 {fish}</Text>
          {empty && <Text style={styles.warning}>!</Text>}
        </View>}
      </View>
      {(hungry.length > 0 || cold.length > 0) && (
        <View style={styles.alerts}>
          {[
            { people: hungry, icon: '🍽', label: 'Honger', color: '#892d14', backgroundColor: '#ffe1c1' },
            { people: cold, icon: '❄', label: 'Koud', color: '#154969', backgroundColor: '#d8f1ff' },
          ].map(({ people, icon, label, color, backgroundColor }) => {
            if (!people.length) return null;
            const names = people.map(p => p.name).join(', ');
            return <Text key={label} accessibilityLabel={label + ' ' + names} style={[styles.alert, { color, backgroundColor }]}>
              {icon} {people.length > 2 ? people.length : names}
            </Text>;
          })}
        </View>
      )}
      {children}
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
    width: 252,
    justifyContent: 'space-between',
    paddingVertical: 5,
    paddingHorizontal: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(251, 245, 233, 0.95)',
    shadowColor: '#3f2e22',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  sep: { width: 1, height: 16, backgroundColor: UI.line },
  food: { flexDirection: 'row', width: 126, alignItems: 'center', justifyContent: 'space-between', padding: 3, borderRadius: 9 },
  empty: { backgroundColor: '#ffd7be' },
  warning: { color: UI.danger, fontWeight: '900' },
  value: { color: UI.ink, fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'] },
  alerts: { flexDirection: 'row', gap: 6 },
  alert: { paddingHorizontal: 9, paddingVertical: 3, fontSize: 12, fontWeight: '700', borderRadius: 12, overflow: 'hidden' },
});
