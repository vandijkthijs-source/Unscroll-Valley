/**
 * Plannen, met dezelfde indeling als de bouwmodus: tabbladen Terrein, Gebouwen, Natuur en
 * Gereedschap, grote pictogrammen. Kies → tik of sleep op de kaart (voorvertoning) → ✓ Plaats.
 * Tik een vaste schaduw om hem te selecteren: eerder doen of uit de rij.
 */
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ITEMS, ITEM_TYPE_IDS, ItemCategory, ItemTypeId } from '../core/catalog';
import { StadMap } from '../core/map';
import { planFor, queueMinutes } from '../core/rest';
import { BALANS, Blueprint, PlanTool, capacity, costOf, labelOf, minutesOf, shortMinutes } from '../core/tasks';
import { RestControls } from '../state/useRest';
import { ITEM_ICONS, TERRAIN_ICONS } from './icons';
import { TaskIcon } from './TaskIcon';
import { RADIUS, UI } from './theme';

type Props = { rest: RestControls; map: StadMap; rotation: number; onRotate: () => void; /** Klaar met plannen: door naar de klok. */ onDone?: () => void };

type Tab = 'terrein' | 'gebouw' | 'natuur' | 'werk';
const TABS: { id: Tab; label: string }[] = [
  { id: 'terrein', label: 'Terrein' },
  { id: 'gebouw', label: 'Gebouwen' },
  { id: 'natuur', label: 'Natuur' },
  { id: 'werk', label: 'Gereedschap' },
];

type Entry = { key: string; label: string; tool: PlanTool; icon?: number; glyph?: string; lockedFor?: number };

/** Jonge bomen plant je samen als "Jonge bomen" (eik en linde om en om). */
const YOUNG: readonly ItemTypeId[] = ['jonge_eik', 'jonge_linde'];

function entries(tab: Tab, totalMinutes: number): Entry[] {
  const lock = (t: ItemTypeId) => {
    const p = planFor(t);
    return p && p.unlockAt > totalMinutes ? p.unlockAt - totalMinutes : undefined;
  };
  const items = (cats: ItemCategory[], kind: 'bouwen' | 'planten') =>
    ITEM_TYPE_IDS.filter((t) => cats.includes(ITEMS[t].category) && t !== 'kampvuur' && !YOUNG.includes(t)).map<Entry>((t) => ({
      key: t,
      label: ITEMS[t].name.replace(/^Het /, ''),
      tool: kind === 'bouwen' ? { kind: 'bouwen', type: t } : { kind: 'planten', type: t },
      icon: ITEM_ICONS[t],
      lockedFor: lock(t),
    }));
  switch (tab) {
    case 'terrein':
      return [
        { key: 'gras', label: 'Gras', tool: { kind: 'grond', ground: 'gras' }, icon: TERRAIN_ICONS.gras },
        { key: 'water', label: 'Water', tool: { kind: 'grond', ground: 'water' }, icon: TERRAIN_ICONS.water },
        { key: 'pad', label: 'Zandpad', tool: { kind: 'pad' }, icon: TERRAIN_ICONS.pad },
        ...items(['brug'], 'bouwen'),
      ];
    case 'gebouw':
      return items(['gebouw'], 'bouwen');
    case 'natuur':
      return [{ key: 'bomen', label: 'Jonge bomen', tool: { kind: 'planten' }, icon: ITEM_ICONS.jonge_eik }, ...items(['natuur'], 'planten')];
    case 'werk':
      return [{ key: 'weg', label: 'Weghalen', tool: { kind: 'kappen' }, glyph: '🪓' }];
  }
}

function tabOf(tool: PlanTool | null): Tab {
  if (!tool) return 'gebouw';
  if (tool.kind === 'grond' || tool.kind === 'pad') return 'terrein';
  if (tool.kind === 'bouwen') return ITEMS[tool.type].category === 'brug' ? 'terrein' : 'gebouw';
  if (tool.kind === 'planten') return 'natuur';
  return 'werk';
}

function same(a: PlanTool | null, b: PlanTool) {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === 'bouwen' && b.kind === 'bouwen') return a.type === b.type;
  if (a.kind === 'planten' && b.kind === 'planten') return a.type === b.type;
  if (a.kind === 'grond' && b.kind === 'grond') return a.ground === b.ground;
  return true;
}

const HINTS: Record<PlanTool['kind'], string> = {
  kappen: 'Tik wat weg moet',
  pad: 'Sleep over het gras',
  grond: 'Sleep over de kaart',
  planten: 'Tik op gras',
  verkennen: 'Tik op de nevel',
  bouwen: 'Tik een plek',
};

const probe = (tool: PlanTool) => ({ id: '', q: 0, r: 0, rotation: 0, done: 0, ...tool }) as Blueprint;

function total(list: readonly Blueprint[]) {
  return {
    minutes: list.reduce((s, b) => s + minutesOf(b), 0),
    wood: list.reduce((s, b) => s + (b.site ? 0 : costOf(b).wood), 0),
  };
}

export function PlanBar({ rest, map, rotation, onRotate, onDone }: Props) {
  const progress = rest.progress!;
  const queue = progress.blueprints;
  const tool = rest.planning;
  const [tab, setTab] = useState<Tab>(() => tabOf(tool));
  const list = entries(tab, progress.totalMinutes);

  const pending = rest.pending;
  const okPending = pending.filter((p) => !p.reason).map((p) => p.bp);
  const blocked = pending.find((p) => p.reason)?.reason;
  const selected = queue.find((b) => b.id === rest.selected);
  const needed = queueMinutes(progress, map, okPending);
  const room = capacity(map) + queue.filter((b) => b.kind === 'bouwen' && !b.site && b.type).reduce((n, b) => n + (BALANS.opslag[b.type!] ?? 0), 0);
  const tooBig = tool?.kind === 'bouwen' && costOf(probe(tool)).wood > room;

  // bovenste regel: bevestigen, geselecteerde schaduw, of uitleg met het totaal
  let head;
  if (pending.length) {
    const c = total(okPending);
    const first = pending[0].bp;
    const name = labelOf(first).replace(/^Het /, '');
    head = (
      <>
        <TaskIcon kind={first.kind} type={first.type} ground={first.ground} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {okPending.length > 1 ? `${okPending.length}× ${name}` : name}
          </Text>
          <Text style={[styles.sub, blocked && !okPending.length && styles.bad]} numberOfLines={1}>
            {blocked && !okPending.length ? blocked : `${shortMinutes(c.minutes)} rust${c.wood ? ` · ${c.wood} hout` : ''}`}
          </Text>
        </View>
        {first.kind === 'bouwen' && <Round label="⟳" a11y="Draaien" onPress={rest.rotatePending} />}
        <Round label="✕" a11y="Annuleren" onPress={rest.cancelPending} />
        <Pressable
          accessibilityRole="button"
          disabled={!okPending.length}
          onPress={rest.confirm}
          style={({ pressed }) => [styles.confirm, !okPending.length && styles.disabled, pressed && styles.pressed]}
        >
          <Text style={styles.confirmLabel}>✓ Plaats</Text>
        </Pressable>
      </>
    );
  } else if (selected) {
    const i = queue.indexOf(selected);
    head = (
      <>
        <TaskIcon kind={selected.kind} type={selected.type} ground={selected.ground} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {i + 1}. {labelOf(selected).replace(/^Het /, '')}
          </Text>
          <Text style={styles.sub}>{shortMinutes(minutesOf(selected))} rust</Text>
        </View>
        {i > 0 && <Round label="‹" a11y="Eerder doen" onPress={() => rest.forward(selected.id)} />}
        <Round label="🗑" a11y="Uit de rij" onPress={() => rest.remove(selected.id)} />
        <Round label="✓" a11y="Klaar" onPress={() => rest.select(null)} />
      </>
    );
  } else {
    head = (
      <>
        <View style={styles.total}>
          <Text style={styles.totalValue}>{needed === null ? '—' : shortMinutes(needed)}</Text>
          <Text style={styles.totalLabel}>rust</Text>
        </View>
        <Text style={[styles.hint, tooBig && styles.bad]} numberOfLines={1}>
          {tooBig ? 'Bouw eerst een houtstapel' : tool ? HINTS[tool.kind] : 'Kies wat ze gaan doen'}
        </Text>
        {tool?.kind === 'bouwen' && <Round label="⟳" a11y="Draai de schaduw" onPress={onRotate} rotate={-rotation * 60} />}
        <Pressable accessibilityRole="button" onPress={onDone ?? (() => rest.setPlanning(null))} style={({ pressed }) => [styles.done, pressed && styles.pressed]}>
          <Text style={styles.doneLabel}>Verder ›</Text>
        </Pressable>
      </>
    );
  }

  return (
    <View style={styles.panel}>
      <View style={styles.head}>{head}</View>

      {queue.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.queue}>
          {queue.map((b, i) => (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={`${i + 1}: ${labelOf(b)}`}
              onPress={() => rest.select(rest.selected === b.id ? null : b.id)}
              style={[styles.mini, rest.selected === b.id && styles.miniOn]}
            >
              <TaskIcon kind={b.kind} type={b.type} ground={b.ground} size={22} />
              <Text style={styles.miniNumber}>{i + 1}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
        {list.map((e) => {
          const active = same(tool, e.tool);
          const locked = e.lockedFor !== undefined;
          const b = probe(e.tool);
          const c = costOf(b);
          return (
            <Pressable
              key={e.key}
              disabled={locked}
              onPress={() => rest.setPlanning(e.tool)}
              style={({ pressed }) => [styles.item, active && styles.itemActive, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled: locked }}
              accessibilityLabel={e.label}
            >
              {e.icon ? (
                <Image source={e.icon} style={[styles.icon, locked && { opacity: 0.35 }]} resizeMode="contain" />
              ) : (
                <Text style={styles.glyph}>{e.glyph}</Text>
              )}
              <Text style={[styles.itemLabel, active && styles.itemLabelActive]} numberOfLines={1}>
                {e.label}
              </Text>
              <Text style={styles.cost} numberOfLines={1}>
                {locked ? `🔒 ${shortMinutes(e.lockedFor!)}` : e.tool.kind === 'kappen' ? '+ hout' : `${shortMinutes(minutesOf(b))}${c.wood ? ` · ${c.wood}🪵` : ''}`}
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

function Round({ label, a11y, onPress, rotate }: { label: string; a11y: string; onPress: () => void; rotate?: number }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
      <Text style={[styles.roundLabel, rotate ? { transform: [{ rotate: `${rotate}deg` }] } : null]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: UI.paper,
    borderRadius: 24,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, minHeight: 40 },
  hint: { flex: 1, color: UI.inkSoft, fontSize: 13, fontWeight: '600' },
  title: { color: UI.ink, fontWeight: '800', fontSize: 15 },
  sub: { color: UI.inkSoft, fontSize: 12, fontWeight: '600' },
  bad: { color: UI.danger },
  total: { flexDirection: 'row', alignItems: 'baseline', gap: 4, backgroundColor: UI.ink, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5 },
  totalValue: { color: UI.paper, fontWeight: '900', fontSize: 15, fontVariant: ['tabular-nums'] },
  totalLabel: { color: UI.gold, fontWeight: '800', fontSize: 10, textTransform: 'uppercase' },
  round: { width: 38, height: 38, borderRadius: 19, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center' },
  roundLabel: { color: UI.ink, fontSize: 17, fontWeight: '800' },
  confirm: { backgroundColor: UI.accent, borderRadius: 19, paddingHorizontal: 16, height: 38, justifyContent: 'center' },
  confirmLabel: { color: UI.paper, fontWeight: '800', fontSize: 14 },
  disabled: { opacity: 0.35 },
  done: { backgroundColor: UI.accent, borderRadius: 999, paddingHorizontal: 16, height: 38, justifyContent: 'center' },
  doneLabel: { color: UI.paper, fontWeight: '800', fontSize: 14 },
  queue: { gap: 8, paddingHorizontal: 14, paddingTop: 4, alignItems: 'center' },
  mini: { width: 34, height: 34, borderRadius: 17, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  miniOn: { borderColor: UI.gold, backgroundColor: UI.paper },
  miniNumber: { position: 'absolute', right: -4, top: -4, minWidth: 15, textAlign: 'center', fontSize: 9, fontWeight: '900', color: UI.paper, backgroundColor: UI.ink, borderRadius: 8, overflow: 'hidden', paddingHorizontal: 3 },
  items: { paddingHorizontal: 12, paddingVertical: 4, gap: 8 },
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
  itemLabel: { fontSize: 11.5, color: UI.ink, textAlign: 'center', marginTop: 2 },
  itemLabelActive: { fontWeight: '700' },
  cost: { fontSize: 10.5, color: UI.inkSoft, fontWeight: '600', marginTop: 1 },
  tabs: { flexDirection: 'row', marginHorizontal: 12, backgroundColor: UI.paperDim, borderRadius: 999, padding: 4 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: UI.paper, shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, elevation: 2 },
  tabLabel: { fontSize: 13, color: UI.inkSoft, fontWeight: '600' },
  tabLabelActive: { color: UI.ink },
});
