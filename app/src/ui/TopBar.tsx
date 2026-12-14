import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CameraController } from '../render/camera';
import { Compass } from './Compass';
import { UI } from './theme';

type Props = {
  compact?: boolean;
  topInset: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onMenu: () => void;
  onFit: () => void;
  saveState: 'bewaard' | 'bezig' | 'fout';
  controller: CameraController;
};

function RoundButton({
  label,
  glyph,
  onPress,
  disabled,
}: {
  label: string;
  glyph: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      accessibilityRole="button"
      hitSlop={6}
      style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Text style={styles.glyph}>{glyph}</Text>
    </Pressable>
  );
}

export function TopBar({ compact, topInset, canUndo, canRedo, onUndo, onRedo, onMenu, onFit, saveState, controller }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={[compact ? styles.corner : styles.bar, { top: topInset + 8 }]} pointerEvents="box-none">
      {!compact && <View style={styles.title}>
        <Text style={styles.titleText}>Unscroll Valley</Text>
        <Text style={styles.subtitle}>
          {saveState === 'bezig' ? 'opslaan…' : saveState === 'fout' ? 'niet opgeslagen' : 'opgeslagen'}
        </Text>
      </View>}
      <View style={[styles.group, compact && styles.vertical]}>
        {compact && <RoundButton label={open ? 'Sluiten' : 'Kaartknoppen'} glyph={open ? '×' : '☰'} onPress={() => setOpen(!open)} />}
        {(!compact || open) && <>
        <RoundButton label="Ongedaan maken" glyph="↶" onPress={onUndo} disabled={!canUndo} />
        <RoundButton label="Opnieuw" glyph="↷" onPress={onRedo} disabled={!canRedo} />
        <Compass controller={controller} />
        <RoundButton label="Hele kaart in beeld" glyph="⤢" onPress={onFit} />
        <RoundButton label="Kaartmenu" glyph={compact ? '⚙' : '☰'} onPress={() => { setOpen(false); onMenu(); }} />
        </>}
      </View>
      {compact && saveState === 'fout' && <Text style={{ color: UI.danger, backgroundColor: UI.paper }}>Opslaan mislukt</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', left: 8, alignItems: 'flex-start' },
  vertical: { flexDirection: 'column', borderRadius: 25, padding: 2 },
  bar: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    backgroundColor: UI.paper,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  titleText: { fontSize: 18, fontWeight: '800', color: UI.ink, letterSpacing: 0.3 },
  subtitle: { fontSize: 11, color: UI.inkSoft, marginTop: -1 },
  group: {
    flexDirection: 'row',
    gap: 6,
    backgroundColor: UI.paper,
    borderRadius: 999,
    padding: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  button: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: UI.paperDim,
  },
  glyph: { fontSize: 20, color: UI.ink, fontWeight: '700' },
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
});
