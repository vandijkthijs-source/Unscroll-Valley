import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { StadMap } from '../core/map';
import { forestCamp, grassField, starterVillage } from '../core/starter';
import { SlotInfo, listSlots, loadMap, saveMap, slotKey } from '../state/storage';
import { RADIUS, UI } from './theme';

type Props = {
  visible: boolean;
  map: StadMap;
  onClose: () => void;
  onReplace: (map: StadMap, note: string) => void;
  onMessage: (text: string, kind?: 'fout' | 'info') => void;
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}-${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function MapMenu({ visible, map, onClose, onReplace, onMessage }: Props) {
  const [slots, setSlots] = useState<SlotInfo[]>([]);
  const refresh = useCallback(() => {
    listSlots().then(setSlots, () => setSlots([]));
  }, []);
  useEffect(() => {
    if (visible) refresh();
  }, [visible, refresh]);

  const save = async (slot: number) => {
    try {
      await saveMap(slotKey(slot), map);
      onMessage(`Opgeslagen in plek ${slot}.`, 'info');
      refresh();
    } catch {
      onMessage('Opslaan is mislukt.');
    }
  };

  const load = async (slot: number) => {
    const res = await loadMap(slotKey(slot)).catch(() => null);
    if (!res) return onMessage(`Plek ${slot} is leeg.`);
    if (!res.ok) return onMessage(res.error);
    const extra = res.warnings.length > 0 ? ` (${res.warnings.length} onderdelen overgeslagen)` : '';
    onReplace(res.map, `Plek ${slot} geladen${extra}.`);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <Text style={styles.heading}>Kaart</Text>
          <Text style={styles.sub}>
            {map.cells.size} tegels · {map.items.size} items · wordt automatisch bewaard
          </Text>

          {slots.map((s) => (
            <View key={s.slot} style={styles.slot}>
              <View style={{ flex: 1 }}>
                <Text style={styles.slotTitle}>Plek {s.slot}</Text>
                <Text style={styles.slotMeta}>
                  {s.savedAt ? `${formatDate(s.savedAt)} · ${s.tiles} tegels · ${s.items} items` : 'leeg'}
                </Text>
              </View>
              <Pressable style={[styles.small, styles.primary]} onPress={() => save(s.slot)}>
                <Text style={styles.primaryText}>Opslaan</Text>
              </Pressable>
              <Pressable
                style={[styles.small, !s.savedAt && styles.disabled]}
                disabled={!s.savedAt}
                onPress={() => load(s.slot)}
              >
                <Text style={styles.smallText}>Laden</Text>
              </Pressable>
            </View>
          ))}

          <Text style={styles.section}>Opnieuw beginnen</Text>
          <View style={styles.row}>
            <Pressable
              style={[styles.wide, styles.primary]}
              onPress={() => {
                onReplace(forestCamp(), 'Je begint bij het kampvuur.');
                onClose();
              }}
            >
              <Text style={styles.primaryText}>Boskamp</Text>
            </Pressable>
            <Pressable
              style={styles.wide}
              onPress={() => {
                onReplace(starterVillage(), 'Het startdorp staat klaar.');
                onClose();
              }}
            >
              <Text style={styles.smallText}>Startdorp</Text>
            </Pressable>
            <Pressable
              style={styles.wide}
              onPress={() => {
                onReplace(grassField(5), 'Een leeg grasveld. Veel bouwplezier!');
                onClose();
              }}
            >
              <Text style={styles.smallText}>Leeg veld</Text>
            </Pressable>
          </View>
          <Text style={styles.note}>Opnieuw beginnen kun je ongedaan maken met ↶.</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(40, 30, 20, 0.35)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  sheet: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: UI.paper,
    borderRadius: 22,
    padding: 20,
    gap: 10,
  },
  heading: { fontSize: 22, fontWeight: '800', color: UI.ink },
  sub: { color: UI.inkSoft, fontSize: 13, marginBottom: 4 },
  slot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: UI.paperDim,
    borderRadius: RADIUS,
    padding: 12,
  },
  slotTitle: { fontWeight: '700', color: UI.ink, fontSize: 15 },
  slotMeta: { color: UI.inkSoft, fontSize: 12, marginTop: 2 },
  small: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: UI.paper,
    borderWidth: 1,
    borderColor: UI.line,
  },
  primary: { backgroundColor: UI.accent, borderColor: UI.accent },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  smallText: { color: UI.ink, fontWeight: '700', fontSize: 13 },
  disabled: { opacity: 0.4 },
  section: { marginTop: 8, fontWeight: '700', color: UI.ink, fontSize: 15 },
  row: { flexDirection: 'row', gap: 8 },
  wide: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    borderRadius: RADIUS,
    backgroundColor: UI.paperDim,
  },
  note: { color: UI.inkSoft, fontSize: 12 },
});
