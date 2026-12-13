/**
 * De rustcirkel: een draaiknop als een keukenwekker. Eén rondje is 60 minuten;
 * elk streepje is een minuut, de verlichte streepjes zijn het hout dat je op het vuur legt.
 * Tijdens het rusten doven de streepjes één voor één: het vuur is de klok.
 */
import { ComponentRef, ReactNode, useRef } from 'react';
import { GestureResponderEvent, Image, ImageSourcePropType, Pressable, StyleSheet, Text, View } from 'react-native';

import { MAX_MINUTES, MIN_MINUTES, STEP_MINUTES } from '../core/rest';
import { UI } from './theme';

export type DialMode = 'kies' | 'brand' | 'klaar';

export type DialMarker = { readonly minute: number; readonly icon?: ImageSourcePropType; readonly glyph?: string; readonly label: string };

type Props = {
  size: number;
  /** Verlichte minuten; mag een kommagetal zijn (het laatste streepje dooft half). */
  lit: number;
  mode: DialMode;
  /** Waar de knop staat; zonder onChange is er geen knop. */
  value?: number;
  onChange?: (minutes: number) => void;
  snaps?: readonly number[];
  markers?: readonly DialMarker[];
  center: ReactNode;
  onCenterPress?: () => void;
  centerLabel?: string;
};

const TICKS = 60;
const WARM_A = '#f3c552';
const WARM_B = '#d4502a';
const GREEN_A = '#9cc66a';
const GREEN_B = '#4f7f2e';

function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((x, i) => Math.round(x + (pb[i] - x) * t)).join(',')})`;
}

/** Hoek (vanaf boven, met de klok mee) naar minuten, zonder over de top heen te springen. */
export function minutesAt(angle: number, previous: number): number {
  const turn = ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let m = Math.round((turn / (2 * Math.PI)) * TICKS / STEP_MINUTES) * STEP_MINUTES;
  if (m === 0 || m === TICKS) m = previous > TICKS / 2 ? MAX_MINUTES : MIN_MINUTES;
  if (previous >= 45 && m <= 15) m = MAX_MINUTES;
  if (previous <= 15 && m >= 45) m = MIN_MINUTES;
  return Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, m));
}

export function RestDial({ size, lit, mode, value, onChange, snaps = [], markers = [], center, onCenterPress, centerLabel }: Props) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  // de waarde tijdens het slepen, zodat snelle bewegingen niet op een oude waarde rekenen
  const current = useRef(0);

  const ring = size / 2 - 22; // buitenrand van de streepjes
  const hub = size * 0.22; // straal van het midden
  const labelR = ring - 29;

  const measure = () =>
    ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      origin.current = { x: x + w / 2, y: y + h / 2 };
    });
  const track = (e: GestureResponderEvent) => {
    if (!onChange) return;
    const dx = e.nativeEvent.pageX - origin.current.x;
    const dy = e.nativeEvent.pageY - origin.current.y;
    if (Math.hypot(dx, dy) < hub * 0.6) return;
    const next = minutesAt(Math.atan2(dx, -dy), current.current);
    if (next !== current.current) {
      current.current = next;
      onChange(next);
    }
  };

  const colorAt = (i: number) =>
    mode === 'klaar' ? mix(GREEN_A, GREEN_B, i / (TICKS - 1)) : mix(WARM_A, WARM_B, i / (TICKS - 1));

  return (
    <View
      ref={ref}
      onLayout={measure}
      style={[styles.dial, { width: size, height: size, borderRadius: size / 2 }]}
      onStartShouldSetResponder={() => !!onChange}
      onMoveShouldSetResponder={() => !!onChange}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        current.current = value ?? 0;
        measure();
        track(e);
      }}
      onResponderMove={track}
      accessibilityRole={onChange ? 'adjustable' : undefined}
      accessibilityLabel={onChange ? `Rusttijd ${value} minuten` : undefined}
      accessibilityActions={onChange ? [{ name: 'increment' }, { name: 'decrement' }] : undefined}
      onAccessibilityAction={(e) => {
        if (!onChange || value === undefined) return;
        const step = e.nativeEvent.actionName === 'increment' ? STEP_MINUTES : -STEP_MINUTES;
        onChange(Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, value + step)));
      }}
    >
      {/* minuutstreepjes */}
      {Array.from({ length: TICKS }, (_, i) => {
        const long = i % 5 === 4;
        const on = Math.min(1, Math.max(0, lit - i));
        const w = long ? 6 : 4;
        const h = long ? 17 : 11;
        return (
          <View key={i} pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${(i + 0.5) * 6}deg` }] }]}>
            <View style={{ position: 'absolute', left: size / 2 - w / 2, top: size / 2 - ring, width: w, height: h, borderRadius: w / 2, backgroundColor: UI.line }} />
            {on > 0 && (
              <View
                style={{
                  position: 'absolute',
                  left: size / 2 - w / 2,
                  top: size / 2 - ring,
                  width: w,
                  height: h,
                  borderRadius: w / 2,
                  backgroundColor: colorAt(i),
                  opacity: on,
                }}
              />
            )}
          </View>
        );
      })}

      {/* klikpunten */}
      {snaps.map((m) => (
        <View key={m} pointerEvents="box-none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${m * 6}deg` }] }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${m} minuten`}
            disabled={!onChange}
            onPress={() => onChange?.(m)}
            style={[styles.snap, { left: size / 2 - 16, top: size / 2 - labelR - 12, transform: [{ rotate: `${-m * 6}deg` }] }]}
          >
            <Text style={[styles.snapLabel, value === m && styles.snapOn]}>{m}</Text>
          </Pressable>
        </View>
      ))}

      {/* project af, nieuw bouwplan */}
      {markers.map((k) => (
        <View key={k.label} pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${k.minute * 6}deg` }] }]}>
          <View
            accessibilityLabel={k.label}
            style={[styles.marker, { left: size / 2 - 13, top: size / 2 - ring - 24, transform: [{ rotate: `${-k.minute * 6}deg` }] }]}
          >
            {k.icon ? <Image source={k.icon} style={styles.markerIcon} resizeMode="contain" /> : <Text style={styles.markerGlyph}>{k.glyph}</Text>}
          </View>
        </View>
      ))}

      {/* de knop */}
      {onChange && value !== undefined && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${value * 6}deg` }] }]}>
          <View style={[styles.knob, { left: size / 2 - 15, top: size / 2 - ring - 7 }]}>
            <View style={styles.knobDot} />
          </View>
        </View>
      )}

      {/* het midden: het kampvuur */}
      <Pressable
        disabled={!onCenterPress}
        onPress={onCenterPress}
        accessibilityRole={onCenterPress ? 'button' : undefined}
        accessibilityLabel={centerLabel}
        style={({ pressed }) => [
          styles.hub,
          mode === 'kies' && styles.hubGo,
          mode === 'klaar' && styles.hubDone,
          { width: hub * 2, height: hub * 2, borderRadius: hub, left: size / 2 - hub, top: size / 2 - hub },
          pressed && { transform: [{ scale: 0.95 }] },
        ]}
      >
        {center}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  dial: {
    backgroundColor: 'rgba(251, 245, 233, 0.97)',
    shadowColor: '#3f2e22',
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  snap: { position: 'absolute', width: 32, height: 24, alignItems: 'center', justifyContent: 'center' },
  snapLabel: { color: UI.inkSoft, fontSize: 13, fontWeight: '700' },
  snapOn: { color: UI.ink, fontSize: 15, fontWeight: '900' },
  marker: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: UI.paper,
    borderWidth: 2,
    borderColor: UI.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerIcon: { width: 20, height: 20 },
  markerGlyph: { fontSize: 12 },
  knob: {
    position: 'absolute',
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: UI.paper,
    borderWidth: 3,
    borderColor: WARM_B,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  knobDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: WARM_B },
  hub: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: UI.ink,
  },
  hubGo: { backgroundColor: UI.ink, borderWidth: 4, borderColor: UI.accent },
  hubDone: { backgroundColor: GREEN_B },
});
