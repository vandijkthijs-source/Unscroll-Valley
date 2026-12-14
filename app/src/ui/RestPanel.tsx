import AsyncStorage from '@react-native-async-storage/async-storage';
import { ReactNode, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { StadMap } from '../core/map';
import { planName, roundEnd, roundFraction } from '../core/rest';
import { formatTime } from '../state/energy';
import { RestControls } from '../state/useRest';
import { DAY_END, DAY_START, TIME_STEP, clockOf } from './TimeSlider';
import { UI } from './theme';

type Props = {
  rest: RestControls;
  map: StadMap;
  bottomInset: number;
  /** Hoogte van het paneel, en hoeveel daarvan de kaart eronder doorloopt (alles: het paneel zweeft, geen lege balk eronder). */
  onHeight: (h: number, overlap: number) => void;
  /** Naar de bouwmodus om rusttijd uit te geven. */
  onBuild: () => void;
  /** Testen: alles wissen en opnieuw beginnen. */
  onReset?: () => void;
  /** Werkbank: begin met zoveel minuten vanaf nu in plaats van de bewaarde eindtijd. */
  startMinutes?: number;
};

const UNTIL_KEY = 'stadje:rust:tot';


function minuteOfDay(ms: number): number {
  const d = new Date(ms);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

/** Ms-tijdstip van vandaag om dit minuutnummer. */
function todayAt(now: number, minute: number): number {
  const d = new Date(now);
  return d.setHours(0, minute, 0, 0);
}

/** Afteltekst: 5:12:30 of 12:05. */
function countdown(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function RestPanel({ rest, bottomInset, onHeight, onBuild, onReset, startMinutes }: Props) {
  const { progress } = rest;
  const now = rest.now;
  // vroegst kiesbare eindtijd: minstens een kwartier vanaf nu, op een kwartier afgerond
  const earliest = Math.max(DAY_START, Math.ceil((minuteOfDay(now) + TIME_STEP) / TIME_STEP) * TIME_STEP);
  const [until, setUntil] = useState(() =>
    startMinutes ? Math.min(DAY_END, Math.ceil((minuteOfDay(now) + startMinutes) / TIME_STEP) * TIME_STEP) : 17 * 60);
  const [speed, setSpeed] = useState(60);
  const [testing, setTesting] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  useEffect(() => {
    if (startMinutes) return;
    AsyncStorage.getItem(UNTIL_KEY).then(value => {
      const m = Number(value);
      if (m >= DAY_START && m <= DAY_END) setUntil(m);
    }).catch(() => undefined);
  }, [startMinutes]);
  const chooseUntil = (m: number) => {
    setUntil(m);
    AsyncStorage.setItem(UNTIL_KEY, String(m)).catch(() => undefined);
  };
  if (!progress) return null;
  const bar = (children: ReactNode) => (
    <View pointerEvents="box-none" style={[styles.frame, { paddingBottom: 8 + bottomInset }]}
      onLayout={e => onHeight(e.nativeEvent.layout.height, e.nativeEvent.layout.height)}>
      <View style={styles.row}>{children}</View>
    </View>
  );
  const button = (label: string, press: () => void, kind: 'main' | 'plain' | 'danger' | 'small' = 'plain',
    disabled = false, hint = label, hold?: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={hint} disabled={disabled}
      onPress={press} onLongPress={hold}
      style={({ pressed }) => [styles.button, styles[kind], (disabled || pressed) && { opacity: .48 }]}>
      <Text numberOfLines={1} style={[styles.label, (kind === 'main' || kind === 'danger') && { color: UI.paper },
        kind === 'small' && { fontSize: 19 }]}>{label}</Text>
    </Pressable>
  );
  if (progress.result) {
    const r = progress.result;
    return bar(<>
      <View style={styles.info}>
        <Text style={styles.title}>{r.stopped ? 'Gestopt' : `+ ${formatTime(r.stored ?? 0)}`}</Text>
        {r.unlocked.length > 0 ? <Text style={styles.detail} numberOfLines={1}>
          Nieuw · {planName(r.unlocked[0])}{r.unlocked.length > 1 ? ` +${r.unlocked.length - 1}` : ''}
        </Text> : <Text style={styles.detail}>Totaal {formatTime(progress.energy ?? 0)}{r.caught ? ` · 🐟 ${r.caught}` : ''}</Text>}
      </View>
      {button('Later', rest.dismissResult)}
      {button('Bouwen', () => { rest.dismissResult(); onBuild(); }, 'main')}
    </>);
  }
  if (progress.round) {
    const round = progress.round;
    if (confirmStop) return bar(<>
      <Text style={[styles.label, { flex: 1, textAlign: 'center' }]}>Stoppen zonder beloning?</Text>
      {button('Terug', () => setConfirmStop(false))}
      {button('Stop', () => { setConfirmStop(false); rest.stop(); }, 'danger')}
    </>);
    const fraction = roundFraction(round, now);
    const left = (roundEnd(round) - now) * .06 / round.secondsPerMinute;
    const end = new Date(round.start + Math.round(round.minutes * 60000));
    const clock = clockOf(end.getHours() * 60 + end.getMinutes() || DAY_END);
    return bar(<>
      <View style={styles.info}>
        <Text style={styles.title}>{round.secondsPerMinute < 60 ? '⏩ ' : ''}{countdown(left)}</Text>
        <Text style={styles.detail}>Tot {clock}</Text>
      </View>
      <View style={styles.info}>
        <Text style={styles.detail}>+{formatTime(round.minutes * fraction)}</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${fraction * 100}%` }]} /></View>
      </View>
      {button('Stoppen', () => setConfirmStop(true))}
    </>);
  }
  if (testing) {
    const toggle = (n: number) => { setSpeed(speed === n ? 60 : n); setTesting(false); setConfirmReset(false); };
    return bar(<>
      {button('1m = 1s', () => toggle(1), speed === 1 ? 'main' : 'plain')}
      {button('1u = 1s', () => toggle(1 / 60), speed < 1 ? 'main' : 'plain')}
      {onReset && button(confirmReset ? 'Zeker?' : '↺', () => confirmReset ? onReset() : setConfirmReset(true),
        confirmReset ? 'danger' : 'small', false, 'Alles opnieuw beginnen')}
      {button('×', () => { setTesting(false); setConfirmReset(false); }, 'small', false, 'Terug naar focus')}
    </>);
  }
  const tooLate = earliest > DAY_END;
  const target = Math.min(DAY_END, Math.max(earliest, until));
  const minutes = (todayAt(now, target) - now) / 60000;
  const start = () => {
    const t = Date.now();
    const duration = (todayAt(t, target) - t) / 60000;
    if (duration > 0) { setConfirmStop(false); rest.start(duration, speed); }
  };
  return bar(<>
    {tooLate ? <Text style={[styles.detail, { flex: 1 }]}>Te laat voor vandaag</Text> : <>
      {button('−', () => chooseUntil(target - TIME_STEP), 'small', target <= earliest, 'Kwartier eerder',
        () => chooseUntil(Math.max(earliest, target - 60)))}
      <View style={styles.info}>
        <Text style={styles.title}>{clockOf(target)}</Text>
        <Text style={styles.detail}>+{formatTime(minutes)}</Text>
      </View>
      {button('+', () => chooseUntil(target + TIME_STEP), 'small', target >= DAY_END, 'Kwartier later',
        () => chooseUntil(Math.min(DAY_END, target + 60)))}
    </>}
    {button('Bouwen', onBuild)}
    {!tooLate && button('Focussen', start, 'main')}
    {button(speed === 60 ? '⋯' : '⏩', () => setTesting(true), 'small', false, 'Testknoppen')}
  </>);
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
  frame: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center', paddingHorizontal: 6 },
  row: { ...PANEL_STYLE, width: '100%', maxWidth: 420, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', padding: 6, gap: 3 },
  info: { flex: 1, alignItems: 'center', gap: 2 },
  title: { color: UI.ink, fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  detail: { color: UI.inkSoft, fontWeight: '600', fontSize: 11 },
  button: { height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 9 },
  label: { color: UI.ink, fontWeight: '800', fontSize: 13 },
  plain: { backgroundColor: UI.paperDim },
  small: { width: 30, paddingHorizontal: 0 },
  main: { backgroundColor: UI.accent },
  danger: { backgroundColor: UI.danger },
  track: { height: 5, width: '90%', backgroundColor: UI.line, borderRadius: 3 },
  fill: { height: 5, borderRadius: 3, backgroundColor: UI.accent },
});
