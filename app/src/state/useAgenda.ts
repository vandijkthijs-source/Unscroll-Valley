import { useEffect, useMemo, useRef, useState } from 'react';
import { campMoment, outing, planTime, type Outing, type PlanTime } from '../core/agenda';
import { FOOD_LIMIT } from '../core/fishing';
import type { StadMap } from '../core/map';
import { productionJobs } from '../core/production';

// De lijst en de wandelaars delen dezelfde starttijden. Een voorraadwijziging
// kan de volgende taak vervangen zonder dat de pauze opnieuw begint.
export function useAgenda(map: StadMap, enabled: boolean, free: boolean, focusing: boolean,
  start: (task: Outing) => void) {
  const [turn, setTurn] = useState({ work: 0, fishing: 0, camp: 0 });
  const [slot, setSlot] = useState<PlanTime | null>(null);
  const [chatting, setChatting] = useState(false);
  const next = useMemo(() => {
    if (!enabled) return;
    const jobs = productionJobs(map, focusing);
    if (!jobs.length) return;
    const id = jobs[turn.work % jobs.length].id;
    const space = FOOD_LIMIT.vis - (map.items.get(id)?.food?.vis ?? 0);
    return outing(jobs, turn.work, turn.fishing, space);
  }, [enabled, map, focusing, turn.work, turn.fishing]);
  const latest = useRef({ next, start });
  useEffect(() => { latest.current = { next, start }; }, [next, start]);

  const idle = enabled && free;
  useEffect(() => {
    if (!idle) return;
    const time = planTime(Date.now(), focusing);
    const begin = setTimeout(() => {
      setSlot(time);
      setChatting(false);
    }, 0);
    const moment = setTimeout(() => setChatting(true), Math.max(0, time.momentAt - Date.now()));
    const work = setTimeout(() => {
      const { next: task, start: run } = latest.current;
      setSlot(null);
      setChatting(false);
      setTurn(t => ({ camp: t.camp + 1, work: t.work + Number(!!task),
        fishing: t.fishing + Number(task?.order === 'Vissen') }));
      if (task) run(task);
    }, Math.max(0, time.workAt - Date.now()));
    return () => { clearTimeout(begin); clearTimeout(moment); clearTimeout(work); };
  }, [idle, focusing, turn.camp]);

  return { slot: idle ? slot : null, next, moment: campMoment(turn.camp), chatting: idle && chatting };
}
