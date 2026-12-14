/**
 * Het rustpaneel: tijd zonder socials levert rusttijd op (⏳), die gebruik je om te bouwen.
 *   A  bij het kampvuur: kies met de schuif tot hoe laat (09:00–24:00) en of je pauzes wilt;
 *   B  rusten: de tijd loopt af, met pauzes van 10 of 15 minuten per 2 uur;
 *   C  terug: zoveel rusttijd erbij → Bouwen.
 * Het paneel klapt in tot één regel. Regels in core/rest.ts, prijzen in state/energy.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ReactNode, useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { StadMap } from '../core/map';
import { PAUSE_LENGTHS, forecast, pauseAt, pausesIn, roundEnd, roundFraction } from '../core/rest';
import { formatTime } from '../state/energy';
import { RestControls } from '../state/useRest';
import { DAY_END, DAY_START, TIME_STEP, TimeSlider, clockOf } from './TimeSlider';
import { UI } from './theme';

type Props = {
  rest: RestControls;
  map: StadMap;
  bottomInset: number;
  /** Hoogte van het paneel, en hoeveel daarvan de kaart eronder mag doorlopen. */
  onHeight: (h: number, overlap: number) => void;
  /** Naar de bouwmodus om rusttijd uit te geven. */
  onBuild: () => void;
  /** Testen: alles wissen en opnieuw beginnen. */
  onReset?: () => void;
  /** Werkbank: begin met zoveel minuten vanaf nu in plaats van de bewaarde eindtijd. */
  startMinutes?: number;
};

const UNTIL_KEY = 'stadje:rust:tot';
const PAUSE_KEY = 'stadje:rust:pauze';

function minuteOfDay(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

/** Ms-tijdstip van vandaag om dit minuutnummer. */
function todayAt(now: number, minute: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + minute * 60_000;
}

/** Afteltekst: 5:12:30 of 12:05. */
function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function RestPanel({ rest, map, bottomInset, onHeight, onBuild, onReset, startMinutes }: Props) {
  const { progress } = rest;
  const now = rest.now;
  // vroegst kiesbare eindtijd: minstens een kwartier vanaf nu, op een kwartier afgerond
  const earliest = Math.max(DAY_START, Math.ceil((minuteOfDay(now) + TIME_STEP) / TIME_STEP) * TIME_STEP);
  const [until, setUntil] = useState(() =>
    startMinutes ? Math.min(DAY_END, Math.ceil((minuteOfDay(now) + startMinutes) / TIME_STEP) * TIME_STEP) : 17 * 60);
  const [pause, setPause] = useState(0);
  // testsnelheid: seconden per rustminuut (60 = echt)
  const [speed, setSpeed] = useState(60);
  const [open, setOpen] = useState(true);
  const [testing, setTesting] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // de laatst gekozen eindtijd en pauze blijven staan
  useEffect(() => {
    if (startMinutes) return;
    AsyncStorage.multiGet([UNTIL_KEY, PAUSE_KEY])
      .then(([[, u], [, p]]) => {
        if (u && Number(u) >= DAY_START && Number(u) <= DAY_END) setUntil(Number(u));
        if (p && (PAUSE_LENGTHS as readonly number[]).includes(Number(p))) setPause(Number(p));
      })
      .catch(() => undefined);
  }, [startMinutes]);
  const chooseUntil = (m: number) => {
    setUntil(m);
    AsyncStorage.setItem(UNTIL_KEY, String(m)).catch(() => undefined);
  };
  const choosePause = (m: number) => {
    setPause(m);
    AsyncStorage.setItem(PAUSE_KEY, String(m)).catch(() => undefined);
  };

  if (!progress) return null;

  const energy = progress.energy ?? 0;
  const sheet = (key: string, body: ReactNode, collapsed?: ReactNode) => (
    <View pointerEvents="box-none" style={[styles.frame, { paddingBottom: 8 + bottomInset }]} onLayout={(e) => onHeight(e.nativeEvent.layout.height, e.nativeEvent.layout.height * 0.7)}>
      <Appear key={`${key}:${open || !collapsed}`} style={{ width: '100%', maxWidth: 420, paddingHorizontal: 8 }}>
        {collapsed && !open ? (
          <View style={[styles.sheet, styles.mini]}>
            {collapsed}
            <Pressable accessibilityRole="button" accessibilityLabel="Paneel uitklappen" hitSlop={8} onPress={() => setOpen(true)} style={styles.fold}>
              <Text style={styles.foldLabel}>▴</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.sheet}>
            {collapsed && (
              <Pressable accessibilityRole="button" accessibilityLabel="Paneel inklappen" hitSlop={8} onPress={() => setOpen(false)} style={[styles.fold, styles.foldTop]}>
                <Text style={styles.foldLabel}>▾</Text>
              </Pressable>
            )}
            {body}
          </View>
        )}
      </Appear>
    </View>
  );

  // C: terug van het rusten
  if (progress.result) {
    const r = progress.result;
    const gained = r.stored ?? 0;
    return sheet(
      'terug',
      <>
        <Text style={styles.kicker}>{r.stopped ? 'Vroeg gestopt' : `${formatTime(r.rested ?? r.minutes)} zonder socials`}</Text>
        <View style={styles.bigEnergy}>
          <Text style={styles.bigEnergyText}>⏳ {gained >= 0 ? `+${formatTime(gained)}` : `−${formatTime(-gained)}`}</Text>
          <Text style={styles.soft}>nu {formatTime(energy)} gespaard{r.caught ? ` · ${r.caught} 🐟 gevangen` : ''}{r.eaten || r.fishEaten ? ` · gegeten: ${[r.fishEaten ? `${r.fishEaten} 🐟` : '', r.eaten ? `${r.eaten} 🫐` : ''].filter(Boolean).join(' ')}` : ''}</Text>
        </View>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={rest.dismissResult} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <Text style={styles.secondaryLabel}>Later</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              rest.dismissResult();
              onBuild();
            }}
            style={({ pressed }) => [styles.go, { flex: 1 }, pressed && styles.pressed]}
          >
            <Text style={styles.goLabel}>Bouwen</Text>
          </Pressable>
        </View>
      </>,
    );
  }

  // B: rusten
  if (progress.round) {
    const round = progress.round;
    const fraction = roundFraction(round, now);
    const elapsed = round.minutes * fraction;
    // aftellen in speeltijd: in testmodus gaat een seconde voor een minuut of een uur
    const left = ((roundEnd(round) - now) / 1000) * (60 / round.secondsPerMinute);
    const endClock = clockOf(minuteOfDay(round.start + round.minutes * 60_000));
    const p = pauseAt(round, elapsed);
    const clockAt = (min: number) => clockOf(minuteOfDay(round.start + min * 60_000));
    // wat er tot nu toe gespaard is, met honger, kou en pauzes meegerekend
    const earning = forecast(progress, map, elapsed).energy;
    const speedLabel = round.secondsPerMinute === 60 ? null : round.secondsPerMinute < 1 ? '⏭ heel snel' : '⏩ snel';
    const stopButton = (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          if (confirmStop) {
            setConfirmStop(false);
            rest.stop();
          } else setConfirmStop(true);
        }}
        style={({ pressed }) => [styles.stop, confirmStop && styles.stopConfirm, pressed && styles.pressed]}
      >
        <Text style={[styles.stopLabel, confirmStop && { color: UI.paper }]}>{confirmStop ? 'Stoppen? Dan krijg je niets' : 'Stoppen'}</Text>
      </Pressable>
    );
    return sheet(
      'rust',
      <>
        <View style={styles.head}>
          <Text style={styles.kicker}>{p?.now ? '☕ Pauze' : 'Focus'}{speedLabel ? ` · ${speedLabel}` : ''}</Text>
          <Text style={styles.bigClock}>{p?.now ? countdown((p.start + p.length - elapsed) * 60) : countdown(left)}</Text>
          <Text style={styles.soft}>
            {p?.now ? `pauze tot ${clockAt(p.start + p.length)}` : `tot ${endClock}`} · <Text style={styles.gain}>⏳ +{formatTime(earning)}</Text>
          </Text>
        </View>
        <View style={styles.progress}>
          <View style={[styles.progressFill, { width: `${fraction * 100}%` }]} />
          {pausesIn(round.minutes, round.pause).map((x) => (
            <View key={x.start} style={[styles.pauseMark, { left: `${(x.start / round.minutes) * 100}%`, width: `${(x.length / round.minutes) * 100}%` }]} />
          ))}
        </View>
        {stopButton}
      </>,
      <Text style={styles.miniText} numberOfLines={1}>
        {p?.now ? '☕ Pauze' : 'Focus'} · {countdown(left)} · ⏳ +{formatTime(earning)}
      </Text>,
    );
  }

  // A: bij het kampvuur
  const tooLate = earliest > DAY_END;
  const target = Math.min(DAY_END, Math.max(earliest, until));
  const minutes = Math.round((todayAt(now, target) - now) / 60_000);
  const pauses = pausesIn(minutes, pause);
  const gain = forecast(progress, map, minutes).energy;
  // op het moment van tikken uitrekenen, zodat de ronde precies om de gekozen tijd eindigt
  const start = () => rest.start((todayAt(Date.now(), target) - Date.now()) / 60_000, speed, pause || undefined);
  const startButton = (flex: boolean) => (
    <Pressable
      accessibilityRole="button"
      disabled={tooLate}
      onPress={start}
      style={({ pressed }) => [styles.go, flex && { flex: 1 }, tooLate && styles.disabled, pressed && styles.pressed]}
    >
      <Text style={styles.goLabel}>Focussen</Text>
    </Pressable>
  );
  const testOn = speed !== 60;
  return sheet(
    'kampvuur',
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Testknoppen"
        hitSlop={8}
        onPress={() => setTesting(!testing)}
        style={[styles.fold, styles.foldRight, testOn && styles.testChipOn]}
      >
        <Text style={[styles.foldLabel, testOn && { color: UI.paper }]}>⋯</Text>
      </Pressable>
      {testing && (
        <View style={styles.testRow}>
          {([[1, '⏩ 1m = 1s', 'Snel testen: 1 minuut is 1 seconde'], [1 / 60, '⏭ 1u = 1s', 'Heel snel testen: 1 uur is 1 seconde']] as const).map(([value, label, a11y]) => {
            const on = speed === value;
            return (
              <Pressable
                key={label}
                onPress={() => setSpeed(on ? 60 : value)}
                accessibilityRole="switch"
                accessibilityLabel={a11y}
                accessibilityState={{ checked: on }}
                style={({ pressed }) => [styles.testChip, on && styles.testChipOn, pressed && styles.pressed]}
              >
                <Text style={[styles.testLabel, on && { color: UI.paper }]}>{label}</Text>
              </Pressable>
            );
          })}
          {onReset && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Alles opnieuw beginnen"
              onPress={() => (confirmReset ? onReset() : setConfirmReset(true))}
              style={({ pressed }) => [styles.testChip, confirmReset && styles.testChipDanger, pressed && styles.pressed]}
            >
              <Text style={[styles.testLabel, confirmReset && { color: UI.paper }]}>{confirmReset ? 'Zeker? ↺' : '↺'}</Text>
            </Pressable>
          )}
        </View>
      )}
      <View style={styles.head}>
        <Text style={styles.kicker}>Focus tot</Text>
        <Text style={styles.bigClock}>{tooLate ? '—' : clockOf(target)}</Text>
        <Text style={styles.soft}>
          {tooLate ? 'Te laat voor vandaag' : <Text style={styles.gain}>⏳ +{formatTime(gain)}</Text>}
          {!tooLate && pauses.length ? ` · ${pauses.length} ${pauses.length === 1 ? 'pauze' : 'pauzes'}` : ''}
        </Text>
      </View>
      {!tooLate && <TimeSlider value={target} min={earliest} onChange={chooseUntil} />}
      <View style={styles.pauseRow}>
        <Text style={styles.pauseTitle}>Pauze per 2 uur</Text>
        <View style={styles.segment}>
          {[0, ...PAUSE_LENGTHS].map((m) => (
            <Pressable
              key={m}
              accessibilityRole="radio"
              accessibilityLabel={m ? `Pauzes van ${m} minuten` : 'Geen pauzes'}
              accessibilityState={{ checked: pause === m }}
              onPress={() => choosePause(m)}
              style={[styles.segmentItem, pause === m && styles.segmentOn]}
            >
              <Text style={[styles.segmentLabel, pause === m && styles.segmentLabelOn]}>{m ? `${m}m` : 'Geen'}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.actions}>
        {energy > 0 && (
          <Pressable accessibilityRole="button" onPress={onBuild} style={({ pressed }) => [styles.secondary, pressed && styles.pressed]}>
            <Text style={styles.secondaryLabel}>Bouwen</Text>
          </Pressable>
        )}
        {startButton(true)}
      </View>
    </>,
    <>
      <Text style={styles.miniText} numberOfLines={1}>
        {tooLate ? 'Te laat voor vandaag' : `Focus tot ${clockOf(target)} · ⏳ +${formatTime(gain)}`}
      </Text>
      {startButton(false)}
    </>,
  );
}

/** Schuift zacht omhoog en in beeld bij elke nieuwe stand. */
function Appear({ children, style }: { children: ReactNode; style?: object }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(t, { toValue: 1, useNativeDriver: false, friction: 8, tension: 70 }).start();
  }, [t]);
  return (
    <Animated.View pointerEvents="box-none" style={[style, { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export const PANEL_STYLE = {
  backgroundColor: 'rgba(251, 245, 233, 0.96)',
  borderRadius: 28,
  shadowColor: '#3f2e22',
  shadowOpacity: 0.18,
  shadowRadius: 22,
  shadowOffset: { width: 0, height: 8 },
  elevation: 8,
} as const;

const styles = StyleSheet.create({
  frame: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  sheet: { ...PANEL_STYLE, paddingHorizontal: 20, paddingVertical: 18, gap: 16 },
  testRow: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 30 },
  testChip: { height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center' },
  testChipOn: { backgroundColor: UI.gold },
  testChipDanger: { backgroundColor: UI.danger },
  testLabel: { color: UI.ink, fontSize: 12, fontWeight: '800' },
  actions: { flexDirection: 'row', gap: 10 },
  secondary: { height: 52, borderRadius: 26, paddingHorizontal: 18, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center' },
  secondaryLabel: { color: UI.ink, fontWeight: '800', fontSize: 15 },
  go: { height: 52, borderRadius: 26, backgroundColor: UI.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  goLabel: { color: UI.paper, fontWeight: '900', fontSize: 17, letterSpacing: 0.3 },
  kicker: { color: UI.inkSoft, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, textAlign: 'center' },
  bigEnergy: { alignItems: 'center', gap: 2 },
  bigEnergyText: { color: UI.accent, fontSize: 40, fontWeight: '900', fontVariant: ['tabular-nums'] },
  soft: { color: UI.inkSoft, fontSize: 13, fontWeight: '600' },
  stop: { alignSelf: 'center', borderRadius: 18, paddingVertical: 6, paddingHorizontal: 16 },
  stopConfirm: { backgroundColor: UI.danger },
  stopLabel: { color: UI.inkSoft, fontWeight: '800', fontSize: 14 },
  pressed: { opacity: 0.6 },
  disabled: { opacity: 0.4 },
  head: { alignItems: 'center', gap: 2, paddingTop: 4 },
  gain: { color: UI.accent, fontWeight: '800' },
  foldRight: { position: 'absolute', top: 12, right: 12, zIndex: 2 },
  segment: { flexDirection: 'row', backgroundColor: UI.paperDim, borderRadius: 16, padding: 3 },
  segmentItem: { height: 28, minWidth: 48, paddingHorizontal: 10, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: UI.paper, shadowColor: '#3f2e22', shadowOpacity: 0.12, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  segmentLabel: { color: UI.inkSoft, fontSize: 13, fontWeight: '700' },
  segmentLabelOn: { color: UI.ink, fontWeight: '800' },
  bigClock: { color: UI.ink, fontSize: 40, fontWeight: '900', fontVariant: ['tabular-nums'] },
  softCenter: { color: UI.inkSoft, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  pauseRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pauseTitle: { color: UI.inkSoft, fontSize: 13, fontWeight: '700', marginRight: 'auto' },
  progress: { height: 6, borderRadius: 3, backgroundColor: UI.line, overflow: 'hidden', marginHorizontal: 8 },
  progressFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: UI.accent },
  pauseMark: { position: 'absolute', top: 0, bottom: 0, backgroundColor: UI.gold },
  mini: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingLeft: 18 },
  miniText: { flex: 1, color: UI.ink, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  fold: { width: 32, height: 32, borderRadius: 16, backgroundColor: UI.paperDim, alignItems: 'center', justifyContent: 'center' },
  foldTop: { position: 'absolute', top: 12, left: 12, zIndex: 2 },
  foldLabel: { color: UI.ink, fontSize: 16, fontWeight: '900' },
});
