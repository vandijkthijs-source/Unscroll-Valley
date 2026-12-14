import type { Village } from '../core/village';
import { useEffect, useMemo, useState } from 'react';
import type { CameraController } from '../render/camera';
import { personAnchor } from '../render/people';
import { Animated, Pressable, ScrollView, useWindowDimensions, StyleSheet, Text, View } from 'react-native';

import { Condition, Needs, profileFor, hungerState, warmthState } from '../core/needs';
import { StadMap } from '../core/map';
import { UI } from './theme';

const LEVEL_COLOR: Record<Condition['level'], string> = { goed: UI.accent, trek: UI.gold, nood: UI.danger };

function Meter({ glyph, title, value, state }: { glyph: string; title: string; value: number; state?: Condition }) {
  const color = state ? LEVEL_COLOR[state.level] : value >= 60 ? UI.accent : UI.gold;
  return (
    <View style={styles.meter}>
      <Text style={styles.meterTitle}>{glyph}</Text>
      <View style={styles.bar} accessibilityLabel={`${title}: ${Math.round(value)} van 100`}>
        <View style={[styles.fill, { width: `${Math.round(value)}%`, backgroundColor: color }]} />
      </View>
      {state && <Text style={styles.condition}>{state.label}</Text>}
    </View>
  );
}

export function PersonCard({ life, camera, id, needs, map, top, onClose }: { life?: Village; camera: CameraController; id: number; needs: Needs; map: StadMap; top: number; onClose: () => void }) {
  const { height, width } = useWindowDimensions();
  const cardWidth = Math.min(204, width - 24);
  const [below, setBelow] = useState(false);
  const [size, setSize] = useState(0);
  const pos = useMemo(() => ({
    x: new Animated.Value(0), y: new Animated.Value(0),
    limit: new Animated.Value(400),
    tail: new Animated.Value(0), visible: new Animated.Value(0),
  }), []);
  useEffect(() => {
    let frame: number;
    function follow(time: number) {
      const anchor = personAnchor(camera, id);
      const feet = personAnchor(camera, id, 0);
      if (anchor && feet && feet.y >= 0 && size && anchor.x >= 0 && anchor.x <= width && anchor.y < height) {
        const left = Math.max(12, Math.min(width - cardWidth - 12, anchor.x - cardWidth / 2));
        pos.x.setValue(left);
        const aboveSpace = anchor.y - top - 20;
        const belowSpace = height - feet.y - 44;
        const flip = aboveSpace < 190 && belowSpace > aboveSpace;
        if (flip !== below) setBelow(flip);
        const limit = Math.min(height - top - 40, Math.max(150, flip ? belowSpace : aboveSpace));
        const y = flip ? feet.y + 16 : anchor.y - Math.min(size, limit) - 16;
        pos.limit.setValue(limit);
        pos.y.setValue(Math.max(top, Math.min(height - size - 20, y + 3 * Math.sin(time / 560))));
        pos.tail.setValue(Math.max(24, Math.min(cardWidth - 24, anchor.x - left)));
        pos.visible.setValue(1);
      } else {
        pos.visible.setValue(0);
        pos.x.setValue(-width);
      }
      frame = requestAnimationFrame(follow);
    }
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [below, camera, id, height, width, cardWidth, size, pos, top]);
  const person = needs.people.find(p => p.id === id);
  if (!person) return null;
  const profile = profileFor(person, needs, map, life);
  return (
    <Animated.View onLayout={e => setSize(e.nativeEvent.layout.height)}
      style={[styles.card, { width: cardWidth, maxHeight: pos.limit,
        opacity: pos.visible, transform: [{ translateX: pos.x }, { translateY: pos.y }] }]}>
      <Animated.View pointerEvents="none" style={[styles.tail, below ? { top: -10 } : { bottom: -10 }, { left: pos.tail }]} />
      <View style={styles.head}>
        <Text style={styles.name}>{person.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Sluiten" hitSlop={10} onPress={onClose}>
          <Text style={styles.close}>✕</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Meter glyph="🍞" title="Honger" value={person.fullness} state={hungerState(person)} />
        <Meter glyph="🔥" title="Warmte" value={person.warmth} state={warmthState(person)} />
        <Meter glyph="💛" title="Geluk" value={profile.happiness} />
        <Meter glyph="💬" title="Sociaal contact" value={profile.social} />
        <Meter glyph="🏡" title="Comfort" value={profile.comfort} />
        <Text style={styles.quote}>“{profile.wish}”</Text>
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    left: 0, top: 0,
    borderWidth: 2, borderColor: '#fffaf0',
    padding: 9,
    gap: 3,
    borderRadius: 16,
    backgroundColor: UI.paper,
    shadowColor: '#3f2e22',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  tail: { position: 'absolute', marginLeft: -10, width: 20, height: 20,
    backgroundColor: UI.paper, borderBottomRightRadius: 5, transform: [{ rotate: '45deg' }] },
  body: { gap: 4 },
  quote: { backgroundColor: UI.accentSoft, color: UI.ink, fontStyle: 'italic', fontSize: 11, lineHeight: 14, padding: 6, borderRadius: 8 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { marginLeft: 26, color: UI.ink, fontSize: 16, fontWeight: '900' },
  close: { color: UI.inkSoft, fontSize: 15, fontWeight: '700' },
  meter: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  condition: { color: UI.ink, fontWeight: '700', fontSize: 10 },
  meterTitle: { width: 22, textAlign: 'center', fontSize: 14 },
  bar: { flex: 1, height: 6, borderRadius: 3, backgroundColor: UI.line, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
