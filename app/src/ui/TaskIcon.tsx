/** Eén pictogram per taak: wat er gebouwd, geplant, weggehaald of verkend wordt. */
import { Image, StyleSheet, Text, View } from 'react-native';

import { ItemTypeId } from '../core/catalog';
import { TaskKind } from '../core/tasks';
import { ITEM_ICONS, TERRAIN_ICONS } from './icons';

export function TaskIcon({ kind, type, ground, size = 28 }: { kind: TaskKind; type?: ItemTypeId; ground?: 'gras' | 'water'; size?: number }) {
  const box = { width: size, height: size };
  if (kind === 'grond') return <Image source={TERRAIN_ICONS[ground ?? 'gras']} style={box} resizeMode="contain" />;
  if (kind === 'bouwen' && type) return <Image source={ITEM_ICONS[type]} style={box} resizeMode="contain" />;
  if (kind === 'planten') return <Image source={ITEM_ICONS[type ?? 'jonge_eik']} style={box} resizeMode="contain" />;
  if (kind === 'pad') return <Image source={TERRAIN_ICONS.pad} style={box} resizeMode="contain" />;
  if (kind === 'kappen' && type) {
    return (
      <View style={box}>
        <Image source={ITEM_ICONS[type]} style={[box, { opacity: 0.75 }]} resizeMode="contain" />
        <Text style={[styles.corner, { fontSize: size * 0.45 }]}>🪓</Text>
      </View>
    );
  }
  return <Text style={{ fontSize: size * 0.7, width: size, textAlign: 'center', lineHeight: size }}>{kind === 'verkennen' ? '🧭' : '🪓'}</Text>;
}

const styles = StyleSheet.create({
  corner: { position: 'absolute', right: -4, bottom: -4 },
});
