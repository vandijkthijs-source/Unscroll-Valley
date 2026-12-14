/**
 * Een eigen bevestiging in het spel (geen browsermelding): bijvoorbeeld voordat je een gebouw weghaalt.
 */
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { PANEL_STYLE } from './RestPanel';
import { UI } from './theme';

type Props = {
  title: string;
  text: string;
  confirm: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export function Confirm({ title, text, confirm, onConfirm, onCancel }: Props) {
  return (
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Annuleren" />
      <View style={styles.card} accessibilityRole="alert">
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.text}>{text}</Text>
        <View style={styles.row}>
          <Pressable accessibilityRole="button" onPress={onCancel} style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
            <Text style={styles.cancelLabel}>Annuleer</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onConfirm} style={({ pressed }) => [styles.danger, pressed && styles.pressed]}>
            <Text style={styles.dangerLabel}>{confirm}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(30,24,18,0.35)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { ...PANEL_STYLE, width: '100%', maxWidth: 360, padding: 20, gap: 10 },
  title: { color: UI.ink, fontSize: 18, fontWeight: '900' },
  text: { color: UI.inkSoft, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 6 },
  cancel: { height: 42, paddingHorizontal: 18, borderRadius: 21, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center' },
  cancelLabel: { color: UI.ink, fontWeight: '800', fontSize: 14 },
  danger: { height: 42, paddingHorizontal: 18, borderRadius: 21, backgroundColor: UI.danger, alignItems: 'center', justifyContent: 'center' },
  dangerLabel: { color: UI.paper, fontWeight: '800', fontSize: 14 },
  pressed: { opacity: 0.7 },
});
