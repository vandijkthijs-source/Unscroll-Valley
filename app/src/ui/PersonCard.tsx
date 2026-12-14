/**
 * Kaartje van een aangetikte bewoner: naam, honger, warmte, de voorraad en wat helpt.
 * De regels staan in core/needs.ts; wie geselecteerd is in render/people.ts.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Condition, Needs, adviceFor, hungerState, warmthState } from '../core/needs';
import { StadMap } from '../core/map';
import { UI } from './theme';

const LEVEL_COLOR: Record<Condition['level'], string> = { goed: UI.accent, trek: UI.gold, nood: UI.danger };

function Meter({ glyph, title, value, state }: { glyph: string; title: string; value: number; state: Condition }) {
  return (
    <View style={styles.meter}>
      <View style={styles.meterHead}>
        <Text style={styles.meterTitle}>{glyph} {title}</Text>
        <Text style={[styles.meterState, { color: LEVEL_COLOR[state.level] }]}>{state.label}</Text>
      </View>
      <View style={styles.bar} accessibilityLabel={`${title}: ${Math.round(value)} van 100, ${state.label}`}>
        <View style={[styles.fill, { width: `${Math.round(value)}%`, backgroundColor: LEVEL_COLOR[state.level] }]} />
      </View>
    </View>
  );
}

export function PersonCard({ id, needs, map, top, onClose }: { id: number; needs: Needs; map: StadMap; top: number; onClose: () => void }) {
  const person = needs.people.find(p => p.id === id);
  if (!person) return null;
  const tip = adviceFor(person, needs, map);
  return (
    <View style={[styles.card, { top }]}>
      <View style={styles.head}>
        <Text style={styles.name}>{person.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Sluiten" hitSlop={10} onPress={onClose}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <Meter glyph="🫐" title="Honger" value={person.fullness} state={hungerState(person)} />
      <Meter glyph="🔥" title="Warmte" value={person.warmth} state={warmthState(person)} />
      <Text style={styles.line}>
        In voorraad: 🫐 {Math.floor(needs.food)}{needs.fish ? ` · 🐟 ${Math.floor(needs.fish)}` : ''}
      </Text>
      {tip && <Text style={styles.tip}>{tip}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 12,
    width: 250,
    padding: 12,
    gap: 8,
    borderRadius: 16,
    backgroundColor: 'rgba(251, 245, 233, 0.97)',
    shadowColor: '#3f2e22',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { color: UI.ink, fontSize: 17, fontWeight: '900' },
  close: { color: UI.inkSoft, fontSize: 15, fontWeight: '700' },
  meter: { gap: 4 },
  meterHead: { flexDirection: 'row', justifyContent: 'space-between' },
  meterTitle: { color: UI.ink, fontSize: 13, fontWeight: '700' },
  meterState: { fontSize: 13, fontWeight: '800' },
  bar: { height: 8, borderRadius: 4, backgroundColor: UI.line, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  line: { color: UI.inkSoft, fontSize: 12, fontWeight: '600' },
  tip: { color: UI.ink, fontSize: 12, lineHeight: 16, backgroundColor: UI.paperDim, padding: 8, borderRadius: 10 },
});
