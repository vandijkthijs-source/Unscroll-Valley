/**
 * Schuifbalk voor een tijdstip op de dag (minuten na middernacht), van 09:00 tot 24:00.
 * Tijden vóór `min` (wat al voorbij is) zijn grijs en niet te kiezen.
 */
import { useRef, useState } from 'react';
import { GestureResponderEvent, LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';

import { UI } from './theme';

export const DAY_START = 9 * 60;
export const DAY_END = 24 * 60;
export const TIME_STEP = 15;

/** 1020 → "17:00"; 1440 → "24:00". */
export function clockOf(minuteOfDay: number): string {
  const m = Math.round(minuteOfDay);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

const TICKS = [9, 12, 15, 18, 21, 24];
const THUMB = 28;

type Props = {
  value: number;
  /** Vroegste kiesbare tijd. */
  min: number;
  onChange: (minuteOfDay: number) => void;
};

export function TimeSlider({ value, min, onChange }: Props) {
  const [width, setWidth] = useState(0);
  const left = useRef(0);
  const span = DAY_END - DAY_START;
  const xOf = (m: number) => ((m - DAY_START) / span) * width;
  const pick = (x: number) => {
    const raw = DAY_START + (Math.min(width, Math.max(0, x)) / Math.max(1, width)) * span;
    const stepped = Math.round(raw / TIME_STEP) * TIME_STEP;
    onChange(Math.min(DAY_END, Math.max(min, stepped)));
  };
  const grant = (e: GestureResponderEvent) => {
    // de balk zelf is het doel (kinderen vangen niets), dus locationX telt vanaf zijn linkerrand
    left.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
    pick(e.nativeEvent.locationX);
  };
  const move = (e: GestureResponderEvent) => pick(e.nativeEvent.pageX - left.current);
  const blocked = Math.max(0, Math.min(width, xOf(min)));
  return (
    <View style={styles.wrap}>
      <View
        style={styles.hit}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={grant}
        onResponderMove={move}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Geen socials tot ${clockOf(value)}`}
        accessibilityValue={{ text: clockOf(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const step = e.nativeEvent.actionName === 'increment' ? TIME_STEP : -TIME_STEP;
          onChange(Math.min(DAY_END, Math.max(min, value + step)));
        }}
      >
        <View pointerEvents="none" style={styles.track}>
          <View style={[styles.blocked, { width: blocked }]} />
          <View style={[styles.fill, { left: blocked, width: Math.max(0, xOf(value) - blocked) }]} />
        </View>
        {width > 0 && <View pointerEvents="none" style={[styles.thumb, { left: xOf(value) - THUMB / 2 }]} />}
      </View>
      <View pointerEvents="none" style={styles.ticks}>
        {TICKS.map((h) => (
          <Text key={h} style={[styles.tick, { left: xOf(h * 60) - 14 }, h * 60 < min && { opacity: 0.4 }]}>
            {String(h).padStart(2, '0')}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: THUMB / 2 },
  hit: { height: 36, justifyContent: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: UI.line, overflow: 'hidden' },
  blocked: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: 'rgba(122, 101, 83, 0.25)' },
  fill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: UI.accent },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: UI.paper,
    borderWidth: 3,
    borderColor: UI.accent,
    shadowColor: '#3f2e22',
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  ticks: { height: 16 },
  tick: { position: 'absolute', width: 28, textAlign: 'center', color: UI.inkSoft, fontSize: 11, fontWeight: '700' },
});
