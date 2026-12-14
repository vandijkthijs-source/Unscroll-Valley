import { missingPiles } from '../state/building';
import { UpgradePiles } from './UpgradePiles';
import { FOOD_LIMIT, roomFor } from '../core/fishing';
/**
 * Zwevende knoppen bij het geselecteerde item: draaien (beide kanten op) en weghalen.
 * Bij een item met bouwfases komt er een regel bij om de fase terug of verder te zetten.
 * Volgt het item over het scherm als je schuift, zoomt, draait of kantelt.
 */
import { useCallback, useState, useSyncExternalStore } from 'react';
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
  villageAction?: { label: string; press: () => void };
  upgrade?: { name: string; cost: number; available: number; benefit: string; onPress: () => void };
};

const BAR_WIDTH = 148;
const BAR_HEIGHT = 48;
const STAGE_HEIGHT = 40;
const STAGE_WIDTH = 250;

export function SelectionBar({ villageAction, onBake, baking, onGrain, farming, onFish, fishing, onTree, controller, map, selected, onRotate, onStage, onRemove, onMove, removeCost, stageControls = true, upgrade, safeBottom = 0 }: Props) {
  const [hint, setHint] = useState<string>();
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
  const production = food || grain || mill;
  const fishFull = food && !roomFor(item.food, 'vis', 1);
  const grainFull = grain && stage === 3 && ![...map.items.values()].some(s => s.type === 'voedsel' && roomFor(s.food, 'graan'));
  const house = !!upgrade && item.type !== 'brug';
  const missing = house ? missingPiles(map, item.type) : [];
  const height = BAR_HEIGHT + (house ? 31 : 0) + (stages || production ? STAGE_HEIGHT + 6 : 0);
  const tree = isTree(item.type) ? item.type : null;
  const play = !tree && !stages;
  const extra = (play || (tree && onTree && !stageControls) ? 46 : 0) + (onMove ? 46 : 0) + (removeCost !== undefined ? 50 : 0);
  const barWidth = upgrade ? Math.min(controller.width - 16, villageAction ? 376 : 332)
    : BAR_WIDTH + extra + (tree && onTree && stageControls ? 96 : 0) + (villageAction ? 86 : 0);
  const width = Math.max(production && stageControls ? 290 : stages ? STAGE_WIDTH : 0, barWidth);
  const short = !!upgrade && upgrade.available < upgrade.cost;
  const blocked = short || missing.length > 0;
  const requirement = missing.length ? 'Bouw eerst een ' + missing.join(' en een ') : '';
  const [x, y] = pos.split(',').map(Number);
  // onder het item, binnen het beeld
  const left = Math.min(Math.max(8, x - width / 2), controller.width - width - 8);
  // onder het item; past dat niet boven het paneel, dan erboven
  const below = y + 0.42 * controller.zoom;
  const top = below + height > controller.height - safeBottom ? Math.max(8, y - 0.42 * controller.zoom - height) : below;

  return (
    <View style={[styles.wrap, { left, top, width }]} accessibilityLabel={`${def(item).name} geselecteerd`}>
      <View style={[styles.bar, { width: barWidth }, !!upgrade && { gap: 4 }]}>
        {play && <Button compact={!!upgrade} glyph="▶" label="Bekijk bouwen" onPress={() => startBuildPreview(item)} />}
        {tree && onTree && <>
          <Button glyph="🌱" label="Bekijk aanplant en groei" onPress={() => onTree({ ...item, type: tree }, true)} />
          {stageControls && <Button glyph="▶" label="Bekijk houtkap" onPress={() => onTree({ ...item, type: tree }, false)} />}
        </>}
        {villageAction && <Pressable accessibilityRole="button" accessibilityLabel="Baby verwelkomen" onPress={villageAction.press} style={[styles.upgrade, { paddingHorizontal: 6 }]}>
          <Text style={styles.upgradeLabel}>{villageAction.label}</Text>
        </Pressable>}
        <Button compact={!!upgrade} glyph="↺" label="Linksom draaien" onPress={() => onRotate(1)} />
        <Button compact={!!upgrade} glyph="↻" label="Rechtsom draaien" onPress={() => onRotate(-1)} />
        {onMove && <Button compact={!!upgrade} glyph="✥" label="Verplaatsen" onPress={onMove} />}
        {upgrade && (
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: blocked }}
            accessibilityLabel={requirement || `Naar ${upgrade.name}, ${upgrade.benefit}, ${formatTime(upgrade.cost)} focustijd`}
            onHoverIn={() => setHint(item.id)} onHoverOut={() => setHint(undefined)}
            onLongPress={() => setHint(item.id)} onPressOut={() => setHint(undefined)}
            onPress={blocked ? () => setHint(hint === item.id ? undefined : item.id) : upgrade.onPress}
            style={({ pressed }) => [styles.inlineUpgrade, blocked && { backgroundColor: UI.inkSoft }, pressed && styles.pressed]}>
            <Text style={styles.upgradeLabel}>↑ {formatTime(upgrade.cost)}</Text>
          </Pressable>
        )}
        {removeCost !== undefined ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Weghalen voor ${formatTime(removeCost)} focustijd`} onPress={onRemove} hitSlop={4}
            style={({ pressed }) => [styles.remove, !!upgrade && { minWidth: 64, paddingHorizontal: 5 }, pressed && styles.pressed]}>
            <Text style={styles.removeLabel}>🗑 {formatTime(removeCost)}</Text>
          </Pressable>
        ) : <Button glyph="✕" label="Weghalen" onPress={onRemove} danger />}
      </View>
      {house && <View style={styles.requirements}>
        <UpgradePiles missing={missing} />
      </View>}
      {upgrade && hint === item.id && (
        <View pointerEvents="none" style={[styles.hint, top < 45 ? { top: height + 4 } : { bottom: height + 4 }]}>
          <Text style={styles.hintText}>{requirement || upgrade.name}{!requirement && ' · ' + upgrade.benefit}{short && !requirement ? ` · Nog ${formatTime(upgrade.cost - upgrade.available)}` : ''}</Text>
        </View>
      )}
      {!stageControls && production && (
        <View style={styles.summary}>
          <Text style={[styles.stage, { flex: 0 }]}>{food
            ? `🐟 ${item.food?.vis ?? 0}/${FOOD_LIMIT.vis}   🌾 ${item.food?.graan ?? 0}/${FOOD_LIMIT.graan}   🍞 ${item.food?.brood ?? 0}/${FOOD_LIMIT.brood}`
            : grain ? (farming ? '🌾 Aan het werk' : def(item).stages?.[stage].name)
              : baking ? '🍞 Aan het bakken' : '🌾 2 graan  →  🍞 2 brood'}</Text>
        </View>
      )}
      {stageControls && mill && (
        <View style={[styles.bar, { width: 290 }]}>
          <Text style={styles.stage}>2 graan → 2 brood</Text>
          <Pressable accessibilityRole="button" disabled={!onBake} onPress={() => onBake?.(item.id)}
            style={[styles.upgrade, !onBake && { opacity: .6 }]}>
            <Text style={styles.upgradeLabel}>{baking ? 'Bezig…' : 'Brood bakken'}</Text>
          </Pressable>
        </View>
      )}
      {stageControls && grain && (
        <View style={[styles.bar, { width: 290 }]}>
          <Text style={styles.stage}>{stage + 1}/4 · {def(item).stages?.[stage].name}</Text>
          <Pressable accessibilityRole="button" disabled={!onGrain || grainFull} onPress={() => onGrain?.(item.id)}
            style={[styles.upgrade, !onGrain && { opacity: .6 }]}>
            <Text style={styles.upgradeLabel}>{farming ? 'Bezig…' : grainFull ? 'Geen plek' : ['Zaaien', 'Verder', 'Verder', 'Oogsten'][stage]}</Text>
          </Pressable>
        </View>
      )}
      {stageControls && food && (
        <View style={[styles.bar, { width: 290 }]}>
          <Text style={styles.stage}>Vis {item.food?.vis ?? 0} · Graan {item.food?.graan ?? 0} · Brood {item.food?.brood ?? 0}</Text>
          <Pressable accessibilityRole="button" disabled={!onFish || fishFull} onPress={() => onFish?.(item.id)}
            style={[styles.upgrade, !onFish && { opacity: .6 }]}>
            <Text style={styles.upgradeLabel}>{fishing ? 'Bezig…' : fishFull ? 'Vol' : 'Vissen'}</Text>
          </Pressable>
        </View>
      )}
      {stages && (
        <View style={[styles.bar, styles.stageBar]}>
          <Button glyph="▶" label="Bekijk bouwen" onPress={() => startBuildPreview(item)} />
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

function Button({ compact,
  glyph,
  label,
  onPress,
  danger,
  disabled,
}: {
  compact?: boolean;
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
      style={({ pressed }) => [styles.button, compact && { width: 35 }, pressed && styles.pressed]}
    >
      <Text style={[styles.glyph, danger && { color: UI.danger }, disabled && { opacity: 0.3 }]}>{glyph}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  inlineUpgrade: { height: 40, paddingHorizontal: 12, borderRadius: 20, backgroundColor: UI.accent, justifyContent: 'center', alignItems: 'center' },
  hint: { position: 'absolute', backgroundColor: UI.ink, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 12 },
  hintText: { color: UI.paper, fontSize: 12, fontWeight: '600' },
  requirements: { backgroundColor: UI.paper, borderRadius: 13, paddingHorizontal: 8, paddingVertical: 2 },
  summary: { backgroundColor: UI.paper, paddingHorizontal: 15, paddingVertical: 7, borderRadius: 16 },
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
