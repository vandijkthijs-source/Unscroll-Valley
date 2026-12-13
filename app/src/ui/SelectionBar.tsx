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

type Props = {
  onTree?: (tree: TreeSite, planting: boolean) => void;
  controller: CameraController;
  map: StadMap;
  selected: string | null;
  onRotate: (steps: number) => void;
  onStage: (steps: number) => void;
  onRemove: () => void;
  /** Fases vrij verzetten (bouwlab). In het spel groeien fases alleen door te rusten. */
  stageControls?: boolean;
};

const BAR_WIDTH = 148;
const BAR_HEIGHT = 48;
const STAGE_HEIGHT = 40;
const STAGE_WIDTH = 250;

export function SelectionBar({ onTree, controller, map, selected, onRotate, onStage, onRemove, stageControls = true }: Props) {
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
  const stages = stageControls ? def(item).stages : undefined;
  const stage = stageOf(item);
  const height = BAR_HEIGHT + (stages ? STAGE_HEIGHT + 6 : 0);
  const tree = isTree(item.type) ? item.type : null;
  const width = stages ? STAGE_WIDTH : BAR_WIDTH + (tree && onTree ? 96 : 0);
  const [x, y] = pos.split(',').map(Number);
  // onder het item, binnen het beeld
  const left = Math.min(Math.max(8, x - width / 2), controller.width - width - 8);
  const top = Math.min(Math.max(8, y + 0.42 * controller.zoom), controller.height - height - 8);

  return (
    <View style={[styles.wrap, { left, top, width }]} accessibilityLabel={`${def(item).name} geselecteerd`}>
      <View style={styles.bar}>
        {tree && onTree && <>
          <Button glyph="🌱" label="Bekijk aanplant en groei" onPress={() => onTree({ ...item, type: tree }, true)} />
          <Button glyph="▶" label="Bekijk houtkap" onPress={() => onTree({ ...item, type: tree }, false)} />
        </>}
        <Button glyph="↺" label="Linksom draaien" onPress={() => onRotate(1)} />
        <Button glyph="↻" label="Rechtsom draaien" onPress={() => onRotate(-1)} />
        <Button glyph="✕" label="Weghalen" onPress={onRemove} danger />
      </View>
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
