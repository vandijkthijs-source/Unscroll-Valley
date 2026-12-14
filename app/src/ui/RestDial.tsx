/**
 * De rustcirkel: een draaiknop als een keukenwekker. Eén rondje is 60 minuten; draai door
 * over de top voor langer rusten (tot 3 uur). Elk vol uur wordt een dunne gouden ring aan de
 * binnenkant. Tijdens het rusten doven de streepjes en ringen rustig uit.
 */
import * as Haptics from 'expo-haptics';
import { ComponentRef, ReactNode, useRef } from 'react';
import { GestureResponderEvent, Image, ImageSourcePropType, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { LAP_MINUTES, MAX_MINUTES, MIN_MINUTES, STEP_MINUTES } from '../core/rest';
import { UI } from './theme';

export type DialMode = 'kies' | 'brand' | 'klaar';

export type DialMarker = { readonly minute: number; readonly icon?: ImageSourcePropType; readonly glyph?: string; readonly label: string };

type Props = {
  size: number;
  /** Verlichte minuten, ook boven de 60; mag een kommagetal zijn. */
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

const TICKS = LAP_MINUTES;
const WARM_A = '#f3c552';
const WARM_B = '#d4502a';
const GREEN_A = '#9cc66a';
const GREEN_B = '#4f7f2e';
/** Hier klikt de knop zacht vast. */
const FEEL = [15, 25, 50, 60, 120, 180];

function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((x, i) => Math.round(x + (pb[i] - x) * t)).join(',')})`;
}

/** Hoekverschil, altijd de korte kant op (−π … π). */
function turnBetween(a: number, b: number) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

/** Volle rondes en het deel van de lopende ronde, voor het tekenen. */
export function laps(lit: number): { full: number; rest: number } {
  if (lit <= 0) return { full: 0, rest: 0 };
  const full = Math.ceil(lit / LAP_MINUTES) - 1;
  return { full, rest: lit - full * LAP_MINUTES };
}

function feel(m: number) {
  if (Platform.OS === 'web') return;
  (FEEL.includes(m) ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light) : Haptics.selectionAsync()).catch(() => undefined);
}

export function RestDial({ size, lit, mode, value, onChange, snaps = [], markers = [], center, onCenterPress, centerLabel }: Props) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  // slepen telt de draaiing op, zodat je over de top heen een volgende ronde in draait
  const drag = useRef({ angle: 0, raw: 0, value: 0 });

  const ring = size / 2 - 22; // buitenrand van de streepjes
  const hub = size * 0.2; // straal van het midden
  const labelR = ring - 38;

  const measure = () =>
    ref.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      origin.current = { x: x + w / 2, y: y + h / 2 };
    });
  const angleOf = (e: GestureResponderEvent) => {
    const dx = e.nativeEvent.pageX - origin.current.x;
    const dy = e.nativeEvent.pageY - origin.current.y;
    return { angle: Math.atan2(dx, -dy), far: Math.hypot(dx, dy) > hub * 0.8 };
  };
  const grant = (e: GestureResponderEvent) => {
    measure();
    const { angle } = angleOf(e);
    const v = value ?? MIN_MINUTES;
    drag.current = { angle, raw: v, value: v };
    // tik op de ring: spring naar die plek binnen de huidige ronde
    const within = (((angle / (2 * Math.PI)) * TICKS) % TICKS + TICKS) % TICKS;
    const lap = Math.floor((v - 0.001) / TICKS);
    const tapped = lap * TICKS + within;
    if (Math.abs(tapped - v) > STEP_MINUTES) move(tapped);
  };
  const move = (raw: number) => {
    drag.current.raw = Math.min(MAX_MINUTES + 2, Math.max(MIN_MINUTES - 2, raw));
    let next = Math.round(drag.current.raw / STEP_MINUTES) * STEP_MINUTES;
    next = Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, next));
    if (next !== drag.current.value) {
      drag.current.value = next;
      feel(next);
      onChange?.(next);
    }
  };
  const track = (e: GestureResponderEvent) => {
    if (!onChange) return;
    const { angle, far } = angleOf(e);
    if (!far) return;
    const delta = turnBetween(drag.current.angle, angle);
    drag.current.angle = angle;
    move(drag.current.raw + (delta / (2 * Math.PI)) * TICKS);
  };

  const colorAt = (i: number) => (mode === 'klaar' ? mix(GREEN_A, GREEN_B, i / (TICKS - 1)) : mix(WARM_A, WARM_B, i / (TICKS - 1)));
  const { full, rest } = laps(lit);
  const knob = value === undefined ? 0 : value % TICKS === 0 ? TICKS : value % TICKS;

  return (
    <View
      ref={ref}
      onLayout={measure}
      style={[styles.dial, { width: size, height: size, borderRadius: size / 2 }]}
      onStartShouldSetResponder={() => !!onChange}
      onMoveShouldSetResponder={() => !!onChange}
      onResponderTerminationRequest={() => false}
      onResponderGrant={grant}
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
      {/* volle uren: dunne ringen aan de binnenkant */}
      {Array.from({ length: full }, (_, k) => {
        const r = ring - 22 - k * 6;
        return (
          <View
            key={`lap${k}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: size / 2 - r,
              top: size / 2 - r,
              width: r * 2,
              height: r * 2,
              borderRadius: r,
              borderWidth: 3,
              borderColor: mode === 'klaar' ? GREEN_A : WARM_A,
              opacity: 0.85 - k * 0.15,
            }}
          />
        );
      })}

      {/* minuutstreepjes van de lopende ronde */}
      {Array.from({ length: TICKS }, (_, i) => {
        const long = i % 5 === 4;
        const on = Math.min(1, Math.max(0, rest - i));
        const w = long ? 6 : 4;
        const h = long ? 17 : 11;
        const base = { position: 'absolute' as const, left: size / 2 - w / 2, top: size / 2 - ring, width: w, height: h, borderRadius: w / 2 };
        return (
          <View key={i} pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${(i + 0.5) * 6}deg` }] }]}>
            <View style={[base, { backgroundColor: full > 0 ? '#f4e3bd' : UI.line }]} />
            {on > 0 && <View style={[base, { backgroundColor: colorAt(i), opacity: on }]} />}
          </View>
        );
      })}

      {/* focuspunten 15, 25, 50 (alleen in de eerste ronde) */}
      {full === 0 &&
        snaps.map((m) => (
          <View key={m} pointerEvents="box-none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${m * 6}deg` }] }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${m} minuten`}
              disabled={!onChange}
              onPress={() => {
                feel(m);
                onChange?.(m);
              }}
              style={[styles.snap, { left: size / 2 - 16, top: size / 2 - labelR - 12, transform: [{ rotate: `${-m * 6}deg` }] }]}
            >
              <Text style={[styles.snapLabel, value === m && styles.snapOn]}>{m}</Text>
            </Pressable>
          </View>
        ))}

      {/* wat in deze tijd af komt */}
      {markers.map((k) => (
        <View key={k.label} pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${(k.minute % TICKS) * 6}deg` }] }]}>
          <View
            accessibilityLabel={k.label}
            style={[styles.marker, { left: size / 2 - 12, top: size / 2 - ring - 22, transform: [{ rotate: `${-(k.minute % TICKS) * 6}deg` }] }]}
          >
            {k.icon ? <Image source={k.icon} style={styles.markerIcon} resizeMode="contain" /> : <Text style={styles.markerGlyph}>{k.glyph}</Text>}
          </View>
        </View>
      ))}

      {/* de knop */}
      {onChange && value !== undefined && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${knob * 6}deg` }] }]}>
          <View style={[styles.glow, { left: size / 2 - 22, top: size / 2 - ring - 14 }]} />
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
  snapLabel: { color: UI.inkSoft, fontSize: 12, fontWeight: '700', opacity: 0.8 },
  snapOn: { color: UI.ink, fontSize: 14, fontWeight: '900', opacity: 1 },
  marker: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: UI.paper,
    borderWidth: 2,
    borderColor: UI.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerIcon: { width: 18, height: 18 },
  markerGlyph: { fontSize: 11 },
  glow: { position: 'absolute', width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(243, 197, 82, 0.28)' },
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
  hub: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: UI.ink },
  hubGo: { backgroundColor: UI.ink, borderWidth: 4, borderColor: UI.accent },
  hubDone: { backgroundColor: GREEN_B },
});
