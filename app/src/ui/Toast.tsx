import { useEffect } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Message } from '../state/sandbox';
import { UI } from './theme';

export function Toast({ message, onDismiss, top }: { message: Message | null; onDismiss: () => void; top: number }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDismiss, message.kind === 'fout' ? 3200 : 2400);
    return () => clearTimeout(t);
  }, [message, onDismiss]);

  if (!message) return null;
  const error = message.kind === 'fout';
  return (
    <Pressable
      onPress={onDismiss}
      style={[styles.toast, { top }, error ? styles.error : styles.info]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.text, error && { color: UI.danger }]}>{message.text}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: 420,
    marginHorizontal: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  error: { backgroundColor: UI.dangerSoft },
  info: { backgroundColor: UI.paper },
  text: { color: UI.ink, fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
