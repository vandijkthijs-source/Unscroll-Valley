/** Kompasknop: wijst waar "boven" van het standaardzicht nu ligt; tikken zet draaiing en kanteling terug. */
import { useCallback, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { CameraController, DEFAULT_PITCH } from '../render/camera';
import { UI } from './theme';

export function Compass({ controller }: { controller: CameraController }) {
  const subscribe = useCallback((fn: () => void) => controller.onChange(fn), [controller]);
  const angle = useSyncExternalStore(subscribe, () => {
    const t = controller.target;
    const a = controller.project(t.u, t.v);
    // in het standaardzicht wijst afnemende u recht omhoog over het scherm
    const b = controller.project(t.u - 1, t.v);
    return Math.round((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI);
  });
  const tilted = useSyncExternalStore(subscribe, () => Math.abs(controller.pitch - DEFAULT_PITCH) > 0.01);
  const changed = angle !== 0 || tilted;
  return (
    <Pressable
      onPress={() => controller.resetView()}
      accessibilityRole="button"
      accessibilityLabel="Zicht terugzetten"
      hitSlop={6}
      style={({ pressed }) => [styles.button, changed && styles.active, pressed && styles.pressed]}
    >
      <Text style={[styles.needle, { transform: [{ rotate: `${angle}deg` }] }]}>▲</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: UI.paperDim,
  },
  active: { backgroundColor: UI.accentSoft },
  needle: { fontSize: 18, color: UI.danger, fontWeight: '800' },
  pressed: { opacity: 0.6 },
});
