import type { Job } from './jobs';
import type { Production } from './production';

export type Solo = 1 | 2;
export type Moment = 'samen' | 'teun' | 'lotte';
export type Outing = Production & { solo?: Solo };
export type PlanTime = { momentAt: number; workAt: number };

export function planTime(now: number, focusing: boolean): PlanTime {
  const momentAt = now + (focusing ? 75000 : 45000);
  return { momentAt, workAt: momentAt + 15000 };
}

export function campMoment(turn: number): Moment {
  return (['samen', 'teun', 'samen', 'lotte'] as const)[turn % 4];
}

export function outing(jobs: Production[], turn: number, fishingTurn: number, space: number): Outing | undefined {
  if (!jobs.length) return;
  const job = jobs[turn % jobs.length];
  if (job.order !== 'Vissen') return job;
  // Met één plek in de kist hoeft er maar één hengel mee.
  const solo = ([1, undefined, 2, undefined] as const)[fishingTurn % 4];
  return { ...job, solo: solo ?? (space === 1 ? (fishingTurn % 4 === 1 ? 2 : 1) : undefined) };
}

export type Activity = { title: string; who: string };
export const together = 'Teun & Lotte';
export const moments: Record<Moment, Activity> = {
  samen: { title: 'Bijpraten', who: together },
  teun: { title: 'Neuriën', who: 'Teun' },
  lotte: { title: 'Een liedje voor Teun', who: 'Lotte' },
};

export function describeOrder(task: { order: string; solo?: Solo }): Activity {
  if (task.order === 'Vissen') return task.solo
    ? { title: 'Vissen', who: task.solo === 1 ? 'Teun' : 'Lotte' }
    : { title: 'Vissen', who: together };
  if (task.order === 'Graan') return { title: 'Graan verzorgen', who: together };
  if (task.order === 'Bakken') return { title: 'Broodjes bakken', who: together };
  return moments.samen;
}

export function describeJob(job: Job): Activity {
  const title = job.kind === 'pad' ? 'Een paadje aanleggen' : job.kind === 'knip' ? 'Het pad losmaken'
    : job.kind === 'weg' ? 'De plek vrijmaken' : job.change === 'pad' ? 'Het pad weghalen' : 'De grond bewerken';
  return { title, who: together };
}
