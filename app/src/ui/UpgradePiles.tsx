import { Image, StyleSheet, View } from 'react-native';

import { ITEMS } from '../core/catalog';
import { HOUSE_PILES } from '../state/building';
import { ITEM_ICONS } from './icons';

type Pile = typeof HOUSE_PILES[number];

export function UpgradePiles({ missing }: { missing: readonly Pile[] }) {
  return <View style={styles.piles}>
    {HOUSE_PILES.map(type => {
      const absent = missing.includes(type);
      return <Image key={type} source={ITEM_ICONS[type]} resizeMode="contain"
        accessibilityLabel={ITEMS[type].name + (absent ? ' ontbreekt' : ' aanwezig')}
        style={[styles.icon, absent && styles.missing]} />;
    })}
  </View>;
}

const styles = StyleSheet.create({
  piles: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  icon: { width: 21, height: 21 },
  missing: { filter: 'grayscale(100%)', opacity: .43 },
});
