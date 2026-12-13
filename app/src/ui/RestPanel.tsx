/**
 * Het rustpaneel: een zwevend kaartje over de kaart met de rustcirkel erop.
 *   A  bij het kampvuur: draai de cirkel, kies een bouwplan, tik het vuur om te rusten;
 *   B  rusten: de streepjes doven één voor één, de kaart blijft zichtbaar;
 *   C  terug: wat de ronde opleverde.
 * Zie docs/rusten-en-progressie.md §2–3.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ReactNode, useEffect, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { ITEMS } from '../core/catalog';
import { StadMap } from '../core/map';
import {
  MAX_MINUTES,
  SNAP_MINUTES,
  clampMinutes,
  forecast,
  nextUnlock,
  projectCost,
  projectItem,
  projectRemaining,
  roundEnd,
  roundFraction,
  stageForWood,
  unlockedPlans,
} from '../core/rest';
import { RestControls } from '../state/useRest';
import { ITEM_ICONS } from './icons';
import { DialMarker, RestDial } from './RestDial';
import { UI } from './theme';

type Props = {
  rest: RestControls;
  map: StadMap;
  bottomInset: number;
  /** Begin met plaatsen: het item-gereedschap kiezen. null = terug naar kijken. */
  onPlace: (type: keyof typeof ITEMS | null) => void;
  /** Hoogte van het paneel (met de cirkel) en hoeveel de cirkel boven het kaartje uitsteekt. */
  onHeight: (h: number, overlap: number) => void;
};

const MINUTES_KEY = 'stadje:rust:minuten';
const WOOD = ITEM_ICONS.houtstapel;
const FIRE = ITEM_ICONS.kampvuur;

export function RestPanel({ rest, map, bottomInset, onPlace, onHeight }: Props) {
  const { progress } = rest;
  const { width } = useWindowDimensions();
  const [minutes, setMinutes] = useState(25);
  const [fast, setFast] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);

  // de laatst gekozen tijd blijft staan
  useEffect(() => {
    AsyncStorage.getItem(MINUTES_KEY)
      .then((t) => t && setMinutes(clampMinutes(Number(t) || 25)))
      .catch(() => undefined);
  }, []);
  const choose = (m: number) => {
    setMinutes(m);
    AsyncStorage.setItem(MINUTES_KEY, String(m)).catch(() => undefined);
  };

  if (!progress) return null;

  const cardWidth = Math.min(width - 20, 420);
  const big = Math.min(250, cardWidth - 120);
  const frame = (key: string, size: number, dial: ReactNode, body: ReactNode) => (
    <View
      pointerEvents="box-none"
      style={[styles.frame, { paddingBottom: 10 + bottomInset }]}
      onLayout={(e) => onHeight(e.nativeEvent.layout.height, size * 0.55)}
    >
      <Appear key={key} style={{ width: cardWidth }}>
        <View style={[styles.card, { marginTop: size * 0.55, paddingTop: size * 0.45 + 10 }]}>{body}</View>
        <View pointerEvents="box-none" style={styles.dialSlot}>
          {dial}
        </View>
      </Appear>
    </View>
  );

  // wachten op een plek op de kaart: alleen een klein briefje, de kaart blijft vrij
  if (rest.pending) {
    return (
      <View pointerEvents="box-none" style={[styles.frame, { paddingBottom: 14 + bottomInset }]} onLayout={(e) => onHeight(e.nativeEvent.layout.height, 0)}>
        <Appear key="plek" style={styles.pill}>
          <Image source={ITEM_ICONS[rest.pending]} style={styles.pillIcon} resizeMode="contain" />
          <Text style={styles.pillText}>Tik een plek voor {ITEMS[rest.pending].name}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              rest.choosePlan(null);
              onPlace(null);
            }}
            style={({ pressed }) => [styles.pillButton, pressed && styles.pressed]}
          >
            <Text style={styles.pillButtonText}>Annuleer</Text>
          </Pressable>
        </Appear>
      </View>
    );
  }

  // C: terug van het rusten
  if (progress.result) {
    const r = progress.result;
    const news = [
      r.built > 0 ? `${r.built} hout in de steiger` : null,
      r.saved > 0 ? `${r.saved} hout op de stapel` : null,
      r.cuts?.length ? (r.cuts.length === 1 ? '1 boom gekapt' : `${r.cuts.length} bomen gekapt`) : null,
      r.discovered ? `${r.discovered} nieuwe tegels verkend` : null,
    ].filter(Boolean) as string[];
    const highlights = [
      r.finished ? `${ITEMS[r.finished].name} is af!` : null,
      ...r.unlocked.map((t) => `Nieuw bouwplan: ${ITEMS[t].name}`),
    ].filter(Boolean) as string[];
    const size = big * 0.82;
    return frame(
      'terug',
      size,
      <RestDial
        size={size}
        lit={r.minutes}
        mode="klaar"
        onCenterPress={rest.dismissResult}
        centerLabel="Verder"
        center={
          <>
            <Text style={styles.hubBig}>+{r.wood}</Text>
            <Text style={styles.hubSmall}>hout</Text>
          </>
        }
      />,
      <>
        <Text style={styles.kicker}>Terug van {r.minutes} minuten rust</Text>
        {highlights.map((h) => (
          <Text key={h} style={styles.highlight}>
            {h}
          </Text>
        ))}
        {news.length > 0 && <Text style={styles.line}>{news.join(' · ')}</Text>}
        <Pressable accessibilityRole="button" onPress={rest.dismissResult} style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
          <Text style={styles.primaryLabel}>Verder</Text>
        </Pressable>
      </>,
    );
  }

  // B: rusten
  if (progress.round) {
    const round = progress.round;
    const left = Math.max(0, roundEnd(round) - rest.now);
    const secs = Math.ceil(left / 1000);
    // in testmodus telt één seconde als een minuut
    const shown = round.secondsPerMinute === 60 ? secs : secs * 60;
    const clock = `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, '0')}`;
    const project = progress.project;
    const task = project ? `De bewoners bouwen aan ${ITEMS[project.type].name}` : 'De bewoners halen hout uit het bos';
    const size = big * 0.78;
    return frame(
      'rust',
      size,
      <RestDial
        size={size}
        lit={round.minutes * (1 - roundFraction(round, rest.now))}
        mode="brand"
        center={
          <>
            <Text style={styles.hubClock}>{clock}</Text>
            <Text style={styles.hubSmall}>{round.secondsPerMinute === 60 ? 'rusten' : 'rusten · snel'}</Text>
          </>
        }
      />,
      <>
        <Text style={styles.task}>{task}</Text>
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
          <Text style={[styles.stopLabel, confirmStop && { color: UI.paper }]}>
            {confirmStop ? 'Toch stoppen? Deze ronde levert dan niets op' : 'Stoppen'}
          </Text>
        </Pressable>
      </>,
    );
  }

  // A: bij het kampvuur
  const project = progress.project;
  const site = projectItem(map, project);
  const plans = unlockedPlans(progress.totalMinutes).filter((p) => p.cost > 0 || !hasItem(map, p.type));
  const next = nextUnlock(progress.totalMinutes);
  const f = forecast(progress, minutes);
  const outcome = [
    f.finishes && project ? `${ITEMS[project.type].name} af` : f.built > 0 ? `${f.built} in de steiger` : null,
    f.saved > 0 ? `+${f.saved} hout` : null,
    ...f.unlocks.map((t) => `nieuw: ${ITEMS[t].name}`),
  ].filter(Boolean);
  const markers: DialMarker[] = [];
  if (project && site && projectRemaining(project) > 0 && projectRemaining(project) <= MAX_MINUTES)
    markers.push({ minute: projectRemaining(project), icon: ITEM_ICONS[project.type], label: `${ITEMS[project.type].name} af` });
  if (next && next.unlockAt - progress.totalMinutes <= MAX_MINUTES)
    markers.push({ minute: next.unlockAt - progress.totalMinutes, glyph: '🔒', label: `Nieuw bouwplan: ${ITEMS[next.type].name}` });

  return frame(
    'kampvuur',
    big,
    <RestDial
      size={big}
      lit={minutes}
      value={minutes}
      onChange={choose}
      mode="kies"
      snaps={SNAP_MINUTES}
      markers={markers}
      onCenterPress={() => rest.start(minutes, fast)}
      centerLabel={`Rust ${minutes} minuten`}
      center={
        <>
          <Image source={FIRE} style={styles.hubFire} resizeMode="contain" />
          <Text style={styles.hubBig}>{minutes}</Text>
          <Text style={styles.hubSmall}>min · rust</Text>
        </>
      }
    />,
    <>
      <Text style={styles.outcome} numberOfLines={1}>
        {outcome.length ? outcome.join(' · ') : `+${f.wood} hout`}
      </Text>

      {project && site ? (
        <View style={styles.projectRow}>
          <Image source={ITEM_ICONS[project.type]} style={styles.projectIcon} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <Text style={styles.projectName} numberOfLines={1}>
              {ITEMS[project.type].name} ·{' '}
              {ITEMS[project.type].stages?.[stageForWood(project.type, project.wood, projectCost(project))]?.name}
            </Text>
            <View style={styles.meter}>
              <View style={[styles.meterFill, { width: `${(project.wood / projectCost(project)) * 100}%` }]} />
            </View>
          </View>
          {projectRemaining(project) <= progress.wood ? (
            <Pressable accessibilityRole="button" onPress={rest.finishNow} style={({ pressed }) => [styles.chipGo, pressed && styles.pressed]}>
              <Text style={styles.chipGoLabel}>Afmaken · {projectRemaining(project)}</Text>
            </Pressable>
          ) : (
            <Text style={styles.small}>
              {project.wood}/{projectCost(project)}
            </Text>
          )}
        </View>
      ) : (
        (plans.length > 0 || next) && (
          <View style={styles.plans}>
            {plans.map((p) => (
              <Pressable
                key={p.type}
                accessibilityRole="button"
                accessibilityLabel={`Bouw ${ITEMS[p.type].name}`}
                onPress={() => {
                  rest.choosePlan(p.type);
                  onPlace(p.type);
                }}
                style={({ pressed }) => [styles.plan, pressed && styles.pressed]}
              >
                <Image source={ITEM_ICONS[p.type]} style={styles.planIcon} resizeMode="contain" />
                <View>
                  <Text style={styles.planLabel} numberOfLines={1}>
                    {ITEMS[p.type].name.replace(/^Het /, '')}
                  </Text>
                  <Text style={styles.small}>{p.cost ? `${p.cost} hout` : 'gratis'}</Text>
                </View>
              </Pressable>
            ))}
            {next && (
              <View style={[styles.plan, styles.locked]}>
                <Text style={styles.lock}>🔒</Text>
                <View>
                  <Text style={styles.planLabel} numberOfLines={1}>
                    {ITEMS[next.type].name.replace(/^Het /, '')}
                  </Text>
                  <Text style={styles.small}>bij {next.unlockAt} min</Text>
                </View>
              </View>
            )}
          </View>
        )
      )}

      <View style={styles.footer}>
        <View style={styles.stat}>
          <Image source={WOOD} style={styles.statIcon} resizeMode="contain" />
          <Text style={styles.statText}>{progress.wood}</Text>
          <Text style={styles.statSoft}> · {progress.totalMinutes} min gerust</Text>
        </View>
        <Pressable
          onPress={() => setFast(!fast)}
          accessibilityRole="switch"
          accessibilityLabel="Tijd versnellen (test)"
          accessibilityState={{ checked: fast }}
          style={[styles.fast, fast && styles.fastOn]}
        >
          <Text style={[styles.fastLabel, fast && { color: UI.paper }]}>{fast ? '1 min = 1 s' : 'snel'}</Text>
        </Pressable>
      </View>
    </>,
  );
}

function hasItem(map: StadMap, type: string) {
  for (const item of map.items.values()) if (item.type === type) return true;
  return false;
}

/** Schuift zacht omhoog en in beeld bij elke nieuwe stand. */
function Appear({ children, style }: { children: ReactNode; style?: object }) {
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(t, { toValue: 1, useNativeDriver: false, friction: 8, tension: 70 }).start();
  }, [t]);
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[style, { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', left: 0, right: 0, bottom: 0, alignItems: 'center' },
  card: {
    backgroundColor: 'rgba(251, 245, 233, 0.95)',
    borderRadius: 28,
    paddingHorizontal: 18,
    paddingBottom: 14,
    gap: 10,
    alignItems: 'stretch',
    shadowColor: '#3f2e22',
    shadowOpacity: 0.2,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  dialSlot: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  hubFire: { width: 28, height: 22, marginBottom: -2 },
  hubBig: { color: UI.paper, fontSize: 34, fontWeight: '900', lineHeight: 38, fontVariant: ['tabular-nums'] },
  hubClock: { color: UI.paper, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] },
  hubSmall: { color: UI.gold, fontSize: 11, fontWeight: '700', letterSpacing: 0.5 },
  kicker: { color: UI.inkSoft, fontWeight: '800', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.8, textAlign: 'center' },
  outcome: { color: UI.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  highlight: { color: UI.accent, fontWeight: '800', fontSize: 18, textAlign: 'center' },
  line: { color: UI.inkSoft, fontSize: 14, textAlign: 'center' },
  task: { color: UI.ink, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  small: { color: UI.inkSoft, fontSize: 12, fontWeight: '600' },
  projectRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: UI.paperDim, borderRadius: 18, padding: 8 },
  projectIcon: { width: 36, height: 36 },
  projectName: { color: UI.ink, fontSize: 14, fontWeight: '700' },
  meter: { height: 6, borderRadius: 3, backgroundColor: UI.line, marginTop: 5, overflow: 'hidden' },
  meterFill: { height: 6, borderRadius: 3, backgroundColor: UI.gold },
  plans: { flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' },
  plan: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 12,
    borderRadius: 18,
    backgroundColor: UI.paperDim,
  },
  locked: { opacity: 0.5 },
  planIcon: { width: 30, height: 30 },
  lock: { fontSize: 18, width: 30, textAlign: 'center' },
  planLabel: { color: UI.ink, fontSize: 13, fontWeight: '700' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stat: { flexDirection: 'row', alignItems: 'center' },
  statIcon: { width: 22, height: 22, marginRight: 4 },
  statText: { color: UI.ink, fontWeight: '800', fontSize: 15 },
  statSoft: { color: UI.inkSoft, fontSize: 13 },
  fast: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: UI.line },
  fastOn: { backgroundColor: UI.accent, borderColor: UI.accent },
  fastLabel: { color: UI.inkSoft, fontWeight: '700', fontSize: 12 },
  chipGo: { backgroundColor: UI.accent, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 7 },
  chipGoLabel: { color: UI.paper, fontWeight: '800', fontSize: 13 },
  primary: { backgroundColor: UI.accent, borderRadius: 24, paddingVertical: 13, alignItems: 'center' },
  primaryLabel: { color: UI.paper, fontWeight: '800', fontSize: 17 },
  stop: { alignSelf: 'center', borderRadius: 20, paddingVertical: 9, paddingHorizontal: 22, backgroundColor: UI.paperDim },
  stopConfirm: { backgroundColor: UI.danger },
  stopLabel: { color: UI.ink, fontWeight: '700', fontSize: 14 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(251, 245, 233, 0.96)',
    borderRadius: 26,
    paddingVertical: 8,
    paddingLeft: 10,
    paddingRight: 8,
    shadowColor: '#3f2e22',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 6,
  },
  pillIcon: { width: 30, height: 30 },
  pillText: { color: UI.ink, fontWeight: '700', fontSize: 14 },
  pillButton: { backgroundColor: UI.paperDim, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 7 },
  pillButtonText: { color: UI.ink, fontWeight: '700', fontSize: 13 },
  pressed: { opacity: 0.6 },
});
