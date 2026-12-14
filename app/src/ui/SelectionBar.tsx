/**
 * Zwevende knoppen bij het geselecteerde item: draaien (beide kanten op) en weghalen.
 * Bij een item met bouwfases komt er een regel bij om de fase terug of verder te zetten.
 * Volgt het item over het scherm als je schuift, zoomt, draait of kantelt.
 */
import { useCallback, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TreeSite, isTree } from '../core/forest';
import { hexToPoint } from '../core/hex';
import { StadMap, def, footprintOf, stageOf } from '../core/map';
import { startBuildPreview } from '../render/buildPreview';
import { CameraController } from '../render/camera';
import { UI } from './theme';
import { formatTime } from '../state/energy';

type Props = {
  onBake?: (id: string) => void;
  baking?: boolean;
  onGrain?: (id: string) => void;
  farming?: boolean;
  onFish?: (id: string) => void;
  fishing?: boolean;
  onTree?: (tree: TreeSite, planting: boolean) => void;
  controller: CameraController;
  map: StadMap;
  selected: string | null;
  onRotate: (steps: number) => void;
  onStage: (steps: number) => void;
  onRemove: () => void;
  /** Oppakken en ergens anders neerzetten. */
  onMove?: () => void;
  /** Zoveel pixels onderin vallen achter een paneel: daar komen de knoppen niet. */
  safeBottom?: number;
  /** Spel: wat weghalen kost (minuten focustijd). */
  removeCost?: number;
  /** Fases vrij verzetten (bouwlab). In het spel groeien fases alleen door te rusten. */
  stageControls?: boolean;
  /** Spel: een afgebouwd gebouw uitbouwen, voor zoveel rusttijd (minuten). */
  upgrade?: { cost: number; onPress: () => void };
};

const BAR_WIDTH = 148;
const BAR_HEIGHT = 48;
const STAGE_HEIGHT = 40;
const STAGE_WIDTH = 250;

export function SelectionBar({ onBake, baking, onGrain, farming, onFish, fishing, onTree, controller, map, selected, onRotate, onStage, onRemove, onMove, removeCost, stageControls = true, upgrade, safeBottom = 0 }: Props) {
  const item = selected ? map.items.get(selected) : undefined;
  const subscribe = useCallback((fn: () => void) => controller.onChange(fn), [controller]);
  // schermpositie als tekst, zodat React alleen bij echte verandering opnieuw tekent
  const pos = useSyncExternalStore(subscribe, () => {
    if (!item) return '';
    const cells = footprintOf(item).map(hexToPoint);
    const u = cells.reduce((s, p) => s + p.u, 0) / cells.length;
    const v = cells.reduce((s, p) => s + p.v, 0) / cells.length;
    const p = controller.project(u, v, 0);
    return `${Math.round(p.x)},${Math.round(p.y)}`;
  });
  if (!item || !pos) return null;
  const mill = item.type === 'molen';
  const grain = item.type === 'graanakker';
  const stages = stageControls && !grain ? def(item).stages : undefined;
  const stage = stageOf(item);
  const food = item.type === 'voedsel';
  const height = BAR_HEIGHT + (stages || food || grain || mill ? STAGE_HEIGHT + 6 : 0);
  const tree = isTree(item.type) ? item.type : null;
  const extra = (onMove ? 46 : 0) + (removeCost !== undefined ? 50 : 0);
  const width = Math.max(food || grain || mill ? 290 : stages ? STAGE_WIDTH : 0, BAR_WIDTH + extra + (tree && onTree ? 96 : 0) + (upgrade ? 110 : 0));
  const [x, y] = pos.split(',').map(Number);
  // onder het item, binnen het beeld
  const left = Math.min(Math.max(8, x - width / 2), controller.width - width - 8);
  // onder het item; past dat niet boven het paneel, dan erboven
  const below = y + 0.42 * controller.zoom;
  const top = below + height > controller.height - safeBottom ? Math.max(8, y - 0.42 * controller.zoom - height) : below;

  return (
    <View style={[styles.wrap, { left, top, width }]} accessibilityLabel={`${def(item).name} geselecteerd`}>
      <View style={[styles.bar, { width: BAR_WIDTH + extra + (tree && onTree ? 96 : 0) + (upgrade ? 110 : 0) }]}>
        {tree && onTree && <>
          <Button glyph="🌱" label="Bekijk aanplant en groei" onPress={() => onTree({ ...item, type: tree }, true)} />
          <Button glyph="▶" label="Bekijk houtkap" onPress={() => onTree({ ...item, type: tree }, false)} />
        </>}
        {upgrade && (
          <Pressable accessibilityRole="button" accessibilityLabel={`Uitbouwen voor ${formatTime(upgrade.cost)} focustijd`} onPress={upgrade.onPress} style={({ pressed }) => [styles.upgrade, pressed && { opacity: 0.6 }]}>
            <Text style={styles.upgradeLabel}>⬆ ⏳{formatTime(upgrade.cost)}</Text>
          </Pressable>
        )}
        <Button glyph="↺" label="Linksom draaien" onPress={() => onRotate(1)} />
        <Button glyph="↻" label="Rechtsom draaien" onPress={() => onRotate(-1)} />
        {onMove && <Button glyph="✥" label="Verplaatsen" onPress={onMove} />}
        {removeCost !== undefined ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Weghalen voor ${formatTime(removeCost)} focustijd`} onPress={onRemove} hitSlop={4}
            style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
            <Text style={styles.removeLabel}>🗑 {formatTime(removeCost)}</Text>
          </Pressable>
        ) : <Button glyph="✕" label="Weghalen" onPress={onRemove} danger />}
      </View>
      {mill && (
        <View style={[styles.bar, { width: 290 }]}>
          <Text style={styles.stage}>2 graan → 2 brood</Text>
          <Pressable accessibilityRole="button" disabled={!onBake} onPress={() => onBake?.(item.id)}
            style={[styles.upgrade, !onBake && { opacity: .6 }]}>
            <Text style={styles.upgradeLabel}>{baking ? 'Bezig…' : 'Brood bakken'}</Text>
          </Pressable>
        </View>
      )}
      {grain && (
        <View style={[styles.bar, { width: 290 }]}>
          <Text style={styles.stage}>{stage + 1}/4 · {def(item).stages?.[stage].name}</Text>
          <Pressable accessibilityRole="button" disabled={!onGrain} onPress={() => onGrain?.(item.id)}
            style={[styles.upgrade, !onGrain && { opacity: .6 }]}>
            <Text style={styles.upgradeLabel}>{farming ? 'Bezig…' : ['Zaaien', 'Verder', 'Verder', 'Oogsten'][stage]}</Text>
          </Pressable>
        </View>
      )}
      {food && (
        <View style={[styles.bar, { width: 290 }]}>
          <Text style={styles.stage}>Vis {item.food?.vis ?? 0} · Graan {item.food?.graan ?? 0} · Brood {item.food?.brood ?? 0}</Text>
          <Pressable accessibilityRole="button" disabled={!onFish} onPress={() => onFish?.(item.id)}
            style={[styles.upgrade, !onFish && { opacity: .6 }]}>
            <Text style={styles.upgradeLabel}>{fishing ? 'Bezig…' : 'Vissen'}</Text>
          </Pressable>
        </View>
      )}
      {stages && (
        <View style={[styles.bar, styles.stageBar]}>
          {def(item).work && <Button glyph="▶" label="Bekijk bouwen" onPress={() => startBuildPreview(item)} />}
          <Button glyph="‹" label="Fase terug" onPress={() => onStage(-1)} disabled={stage === 0} />
          <Text style={styles.stage} numberOfLines={1}>
            {stage + 1}/{stages.length} {stages[stage].name}
          </Text>
          <Button glyph="›" label="Fase verder" onPress={() => onStage(1)} disabled={stage === stages.length - 1} />
        </View>
      )}
    </View>
  );
}

function Button({
  glyph,
  label,
  onPress,
  danger,
  disabled,
}: {
  glyph: string;
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
    >
      <Text style={[styles.glyph, danger && { color: UI.danger }, disabled && { opacity: 0.3 }]}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  upgrade: { height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: UI.accent, alignItems: 'center', justifyContent: 'center' },
  upgradeLabel: { color: UI.paper, fontWeight: '900', fontSize: 14 },
  remove: { height: 40, minWidth: 88, paddingHorizontal: 10, borderRadius: 20, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center' },
  removeLabel: { color: UI.danger, fontWeight: '800', fontSize: 13 },
  wrap: { position: 'absolute', alignItems: 'center', gap: 6 },
  stageBar: { width: STAGE_WIDTH, height: STAGE_HEIGHT },
  stage: { flex: 1, textAlign: 'center', fontSize: 13, fontWeight: '600', color: UI.ink },
  bar: {
    width: BAR_WIDTH,
    height: BAR_HEIGHT,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 4,
    backgroundColor: UI.paper,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 5,
  },
  button: {
    width: 42,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: UI.paperDim,
  },
  glyph: { fontSize: 22, color: UI.ink, fontWeight: '700' },
  pressed: { opacity: 0.6 },
});
