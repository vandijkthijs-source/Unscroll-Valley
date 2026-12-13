import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ITEMS, ITEM_TYPE_IDS, ItemCategory } from '../core/catalog';
import { Tool } from '../state/sandbox';
import { ITEM_ICONS, TERRAIN_ICONS } from './icons';
import { RADIUS, UI } from './theme';

type Tab = 'terrein' | 'gebouw' | 'natuur' | 'werk';

const TABS: { id: Tab; label: string }[] = [
  { id: 'terrein', label: 'Terrein' },
  { id: 'gebouw', label: 'Gebouwen' },
  { id: 'natuur', label: 'Natuur' },
  { id: 'werk', label: 'Gereedschap' },
];

type Entry = { key: string; label: string; tool: Tool; icon?: number; glyph?: string };

function entries(tab: Tab): Entry[] {
  const items = (cats: ItemCategory[]) =>
    ITEM_TYPE_IDS.filter((t) => cats.includes(ITEMS[t].category)).map<Entry>((t) => ({
      key: t,
      label: ITEMS[t].name,
      tool: { kind: 'item', type: t },
      icon: ITEM_ICONS[t],
    }));
  switch (tab) {
    case 'terrein':
      return [
        { key: 'gras', label: 'Gras', tool: { kind: 'gras' }, icon: TERRAIN_ICONS.gras },
        { key: 'water', label: 'Water', tool: { kind: 'water' }, icon: TERRAIN_ICONS.water },
        { key: 'pad', label: 'Zandpad', tool: { kind: 'pad' }, icon: TERRAIN_ICONS.pad },
        ...items(['brug']),
      ];
    case 'gebouw':
      return items(['gebouw']);
    case 'natuur':
      return items(['natuur']);
    case 'werk':
      return [
        { key: 'kijk', label: 'Rondkijken', tool: { kind: 'kijk' }, glyph: '✋' },
        { key: 'draai', label: 'Draaien', tool: { kind: 'draai' }, glyph: '⟳' },
        { key: 'gum', label: 'Verwijderen', tool: { kind: 'gum' }, glyph: '✕' },
        { key: 'route', label: 'Wandelroute', tool: { kind: 'route' }, glyph: '⇢' },
      ];
  }
}

function sameTool(a: Tool, b: Tool) {
  return a.kind === b.kind && (a.kind !== 'item' || (b.kind === 'item' && a.type === b.type));
}

function hint(tool: Tool): string {
  switch (tool.kind) {
    case 'kijk':
      return 'Tik op een item om het te draaien. Twee vingers: draai, kantel en zoom.';
    case 'gras':
    case 'water':
    case 'pad':
      return 'Sleep over de kaart om te schilderen. Twee vingers schuiven.';
    case 'gum':
      return 'Tik of sleep: eerst het item, dan het pad, dan de grond.';
    case 'draai':
      return 'Tik op een gebouw, boom of brug om hem te draaien.';
    case 'route':
      return 'Tik op een vertrekpunt en dan op een bestemming.';
    case 'item':
      return 'Sleep en laat los. Tik met een tweede vinger om te draaien.';
  }
}

type Props = {
  tool: Tool;
  placeRotation: number;
  onTool: (tool: Tool) => void;
  onRotate: () => void;
  bottomInset: number;
};

export function ToolPanel({ tool, placeRotation, onTool, onRotate, bottomInset }: Props) {
  const [tab, setTab] = useState<Tab>('terrein');
  const list = entries(tab);
  const showRotate = tool.kind === 'item';

  return (
    <View style={[styles.panel, { paddingBottom: 10 + bottomInset }]}>
      <View style={styles.hintRow}>
        <Text style={styles.hint} numberOfLines={1}>
          {hint(tool)}
        </Text>
        {showRotate && (
          <Pressable
            onPress={onRotate}
            style={({ pressed }) => [styles.rotate, pressed && styles.pressed]}
            accessibilityLabel="Voorvertoning draaien"
          >
            <Text style={[styles.rotateGlyph, { transform: [{ rotate: `${-placeRotation * 60}deg` }] }]}>⟳</Text>
            <Text style={styles.rotateLabel}>Draai</Text>
          </Pressable>
        )}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
        {list.map((e) => {
          const active = sameTool(e.tool, tool);
          return (
            <Pressable
              key={e.key}
              onPress={() => onTool(e.tool)}
              style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={e.label}
            >
              {e.icon ? (
                <Image source={e.icon} style={styles.icon} resizeMode="contain" />
              ) : (
                <Text style={[styles.glyph, e.key === 'gum' && { color: UI.danger }]}>{e.glyph}</Text>
              )}
              <Text style={[styles.itemLabel, active && styles.itemLabelActive]} numberOfLines={2}>
                {e.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.tabs}>
        {TABS.map((t) => (
          <Pressable
            key={t.id}
            onPress={() => setTab(t.id)}
            style={[styles.tab, tab === t.id && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === t.id }}
          >
            <Text style={[styles.tabLabel, tab === t.id && styles.tabLabelActive]}>{t.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: UI.paper,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 10,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    minHeight: 34,
    gap: 10,
  },
  hint: { flex: 1, color: UI.inkSoft, fontSize: 13 },
  rotate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: UI.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  rotateGlyph: { fontSize: 18, color: UI.accent, fontWeight: '700' },
  rotateLabel: { color: UI.accent, fontWeight: '700', fontSize: 13 },
  items: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  item: {
    width: 82,
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: RADIUS,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: UI.paperDim,
  },
  itemActive: { borderColor: UI.accent, backgroundColor: UI.accentSoft },
  pressed: { opacity: 0.7 },
  icon: { width: 58, height: 58 },
  glyph: { fontSize: 30, lineHeight: 58, height: 58, color: UI.ink, textAlign: 'center' },
  itemLabel: { fontSize: 11.5, color: UI.ink, textAlign: 'center', marginTop: 2, minHeight: 28 },
  itemLabelActive: { fontWeight: '700' },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 12,
    backgroundColor: UI.paperDim,
    borderRadius: 999,
    padding: 4,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: UI.paper, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, elevation: 2 },
  tabLabel: { fontSize: 13, color: UI.inkSoft, fontWeight: '600' },
  tabLabelActive: { color: UI.ink },
});
