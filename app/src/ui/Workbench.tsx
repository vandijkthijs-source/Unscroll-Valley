/**
 * UI-werkbank (web: /?ui=1): alle rustschermen naast elkaar op telefoonformaat, met vaste
 * nepdata en zonder 3D-kaart. Zelfde componenten als in het spel, dus wat hier goed is,
 * staat ook in de game. Om snel samen kleine aanpassingen te doen.
 */
import { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { hex } from '../core/hex';
import { StadMap } from '../core/map';
import { Progress, START_PROGRESS, queueMinutes } from '../core/rest';
import { Blueprint, PlanTool, addBlueprint, blueprintFor, validSpots } from '../core/tasks';
import { forestCamp } from '../core/starter';
import type { Pending, RestControls } from '../state/useRest';
import { RestPanel } from './RestPanel';
import { UI } from './theme';

const NOW = Date.now();
const noop = () => undefined;

function queueOn(map: StadMap): Blueprint[] {
  // elke taak op een plek waar hij echt kan
  const tools: PlanTool[] = [{ kind: 'bouwen', type: 'houtstapel' }, { kind: 'kappen' }, { kind: 'pad' }, { kind: 'bouwen', type: 'lindenhuisje' }, { kind: 'planten' }];
  let queue: Blueprint[] = [];
  tools.forEach((tool, i) => {
    for (const h of validSpots(map, queue, tool)) {
      const res = addBlueprint(map, queue, blueprintFor(tool, h, 0, `b${i + 1}`, map));
      if ('queue' in res) {
        queue = res.queue;
        break;
      }
    }
  });
  return queue;
}

function controls(progress: Progress, extra: Partial<RestControls> = {}): RestControls {
  return {
    progress,
    now: NOW,
    displayMap: MAP,
    blueprints: progress.blueprints,
    assigned: [],
    work: null,
    wood: progress.wood,
    planning: null,
    setPlanning: noop,
    planAt: () => null,
    pending: [] as Pending[],
    confirm: noop,
    cancelPending: noop,
    rotatePending: noop,
    selected: null,
    select: noop,
    spots: [],
    remove: noop,
    forward: noop,
    start: noop,
    stop: noop,
    dismissResult: noop,
    ...extra,
  } as RestControls;
}

const MAP = forestCamp();
const QUEUE = queueOn(MAP);
const WITH_QUEUE: Progress = { ...START_PROGRESS, wood: 20, blueprints: QUEUE, nextBlueprint: 6 };

type Screen = { title: string; rest: RestControls; minutes?: number; step?: 'kamp' | 'klok' };

const SCREENS: Screen[] = [
  { title: 'Kampvuur · leeg', rest: controls(START_PROGRESS) },
  { title: 'Kampvuur · rij', rest: controls({ ...WITH_QUEUE, energy: 14 }) },
  { title: 'Klok · na plannen', rest: controls(WITH_QUEUE), minutes: 40, step: 'klok' },
  { title: 'Klok · extra tijd (1:30)', rest: controls(WITH_QUEUE), minutes: 90, step: 'klok' },
  {
    title: 'Rusten',
    rest: controls({ ...WITH_QUEUE, round: { start: NOW - 7 * 60_000, minutes: 25, secondsPerMinute: 60 } }, {
      assigned: ['b1'],
      blueprints: [{ ...QUEUE[0], done: 2 }, ...QUEUE.slice(1)],
    }),
  },
  {
    title: 'Terug',
    rest: controls({
      ...START_PROGRESS,
      wood: 12,
      result: {
        minutes: 25,
        energy: 50,
        wood: 12,
        completed: [
          { kind: 'bouwen', type: 'houtstapel' },
          { kind: 'kappen' },
          { kind: 'pad' },
          { kind: 'pad' },
        ],
        unlocked: [],
        newVillagers: 0,
        stored: 20,
      },
    }),
  },
  { title: 'Plannen · kiezen', rest: controls(WITH_QUEUE, { planning: { kind: 'bouwen', type: 'lindenhuisje' } }) },
  {
    title: 'Plannen · voorvertoning',
    rest: controls(WITH_QUEUE, {
      planning: { kind: 'pad' },
      pending: [0, 1, 2].map((i) => ({ bp: blueprintFor({ kind: 'pad' }, hex(0, 2 + i), 0, `p${i}`, MAP), reason: null })),
    }),
  },
  { title: 'Plannen · geselecteerd', rest: controls(WITH_QUEUE, { planning: { kind: 'kappen' }, selected: 'b4' }) },
];

export function Workbench() {
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.grid}>
      <Text style={styles.head}>UI-werkbank · {queueMinutes(WITH_QUEUE, MAP) ?? '—'} min voor de rij</Text>
      <View style={styles.row}>
        {SCREENS.map((s) => (
          <Phone key={s.title} title={s.title}>
            <RestPanel rest={s.rest} map={MAP} bottomInset={0} onHeight={noop} onBuild={noop} onReset={noop} startMinutes={s.minutes} />
          </Phone>
        ))}
      </View>
    </ScrollView>
  );
}

function Phone({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.cell}>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.phone}>
        {/* nepkaart: gras en water, zodat kleuren en schaduwen kloppen */}
        <View style={styles.water} />
        <View style={styles.grass} />
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#e9e3d6' },
  grid: { padding: 20, gap: 12 },
  head: { color: UI.ink, fontWeight: '800', fontSize: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  cell: { gap: 6 },
  title: { color: UI.inkSoft, fontWeight: '700', fontSize: 13 },
  phone: { width: 390, height: 780, borderRadius: 28, overflow: 'hidden', backgroundColor: '#8fb85a', borderWidth: 6, borderColor: '#2b2420' },
  water: { position: 'absolute', left: 0, right: 0, top: 120, height: 90, backgroundColor: '#3f9aa6' },
  grass: { position: 'absolute', left: 0, right: 0, top: 210, bottom: 0, backgroundColor: '#93bd5c' },
});
