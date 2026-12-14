import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StadMap } from '../core/map';
import { fishStock } from '../core/needs';
import { Progress } from '../core/rest';
import { nextStory, stories, Story, villageSites } from '../core/village';
import { Action } from './sandbox';

export function useVillage(map: StadMap, progress: Progress | null, minute: number, busy: boolean,
  record: (story: Story, date: Date) => void, dispatch: (a: Action) => void) {
  const sites = useMemo(() => villageSites(map), [map]);
  const [story, setStory] = useState<Story>();
  const pendingFish = useRef(false);
  const last = useRef({ stock: fishStock(map), minutes: progress?.totalMinutes });
  const active = useRef(false);
  const play = useCallback((event: Story) => {
    active.current = true;
    if (event === 'fish') pendingFish.current = false;
    if ((event === 'bread' || event === 'supper') && sites.bakery) dispatch({ type: 'shareBread', id: sites.bakery.id });
    record(event, new Date());
    setStory(event);
    dispatch({ type: 'message', text: stories[event], kind: 'info' });
  }, [dispatch, record, sites]);
  useEffect(() => {
    if (!story) return;
    const timer = setTimeout(() => { active.current = false; setStory(undefined); }, 8500);
    return () => clearTimeout(timer);
  }, [story]);
  useEffect(() => {
    if (!progress) return;
    const stock = fishStock(map);
    const caught = progress.totalMinutes !== last.current.minutes ? progress.result?.caught ?? 0 : 0;
    const count = Math.max(caught, stock - last.current.stock);
    if (count > 0 && Math.random() < 1 - .9 ** count) pendingFish.current = true;
    last.current = { stock, minutes: progress.totalMinutes };
    if (active.current || story || busy || progress.round || progress.result) return;
    const event = nextStory(progress, map, minute, new Date(), pendingFish.current);
    if (event) play(event);
  }, [map, progress, minute, busy, story, play]);
  return { sites, story, play };
}
