import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { describeJob, describeOrder, moments, together, type Activity } from '../core/agenda';
import type { Job } from '../core/jobs';
import { def, type Placed } from '../core/map';
import type { Orders } from '../render/Walkers';
import type { useAgenda } from '../state/useAgenda';

type Props = {
  plan: ReturnType<typeof useAgenda>; sleeping: boolean; site?: Placed;
  job?: Job; jobs?: readonly Job[]; command: Orders['command']; tree: boolean; planting: boolean; work: boolean;
};
type Row = Activity & { when: string | number };
const rest: Activity = { title: 'Bij het vuur', who: together };

function rows({ plan, sleeping, site, job, jobs, command, tree, planting, work }: Props) {
  const list: Row[] = [];
  function add(when: string | number, task: Activity) { list.push({ ...task, when }); }
  if (sleeping) {
    add('Nu', { title: 'Lekker slapen', who: together });
    add('07:00', { title: 'Wakker worden', who: together });
  } else if (tree) add('Nu', { title: planting ? 'Boom planten' : 'Hout halen', who: together });
  else if (site) add('Nu', { title: site.type === 'brug' ? 'Brug bouwen' : def(site).name + ' bouwen', who: together });
  else if (job) add('Nu', describeJob(job));
  else if (work) add('Nu', { title: 'Aan de slag', who: together });
  else if (command) {
    add('Nu', describeOrder(command));
    if (command.order === 'Vissen' && command.solo) {
      add('Nu', { ...rest, who: command.solo === 1 ? 'Lotte' : 'Teun' });
    }
  } else add('Nu', plan.chatting ? moments[plan.moment] : rest);

  const queued = new Map<string, Activity>();
  for (const j of jobs ?? []) {
    if (j === job) continue;
    const task = describeJob(j);
    queued.set(task.title, task);
  }
  for (const task of queued.values()) add('Daarna', task);
  if (plan.slot) {
    if (!plan.chatting) add(plan.slot.momentAt, moments[plan.moment]);
    add(plan.slot.workAt, plan.next ? describeOrder(plan.next) : rest);
  } else if (!sleeping) add('Daarna', rest);
  if (!sleeping) add('00:00', { title: 'Onder de wol', who: together });
  return list;
}

function When({ value }: { value: string | number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (typeof value !== 'number') return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [value]);
  const seconds = typeof value === 'number' ? Math.max(0, Math.ceil((value - now) / 1000)) : 0;
  return <Text style={[styles.label, styles.when]}>{typeof value === 'string' ? value :
    `Over ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</Text>;
}

export function Agenda(props: Props) {
  return <View style={styles.list} pointerEvents="none">
    {rows(props).slice(0, 3).map(({ when, title, who }, index) => (
      <View key={String(when) + index} style={[styles.row, when !== 'Nu' && styles.later]}>
        <Text style={[styles.label, styles.who]} numberOfLines={1}>{who === together ? 'Samen' : who}</Text>
        <Text style={[styles.label, styles.task]} numberOfLines={1}>{title}</Text>
        <When value={when} />
      </View>
    ))}
  </View>;
}

const styles = StyleSheet.create({
  list: { width: 252, gap: 2, paddingHorizontal: 4, backgroundColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  later: { opacity: .87 },
  label: { fontSize: 12, lineHeight: 18, fontWeight: '700', color: '#fffdf5',
    textShadowColor: 'rgba(24,33,19,.95)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  who: { width: 45, textAlign: 'left' },
  task: { flex: 1, textAlign: 'left', fontWeight: '500' },
  when: { textAlign: 'right', width: 60, fontVariant: ['tabular-nums'], fontSize: 11 },
});
