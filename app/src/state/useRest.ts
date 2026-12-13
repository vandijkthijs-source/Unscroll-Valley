/**
 * Rusten in de app: voortgang laden en bewaren, schaduwen inplannen, de ronde bijhouden
 * en afrekenen, en tijdens het rusten tonen wat er op de kaart gebeurt.
 * De regels zelf staan in core/rest.ts en core/tasks.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import { Hex } from '../core/hex';
import { StadMap } from '../core/map';
import { Progress, deserializeProgress, fireStage, liveWork, pileStage, serializeProgress, settle, startRound, stopRound } from '../core/rest';
import { Blueprint, PlanTool, addBlueprint, blueprintAt, blueprintFor, moveForward, removeBlueprint } from '../core/tasks';
import { setStageOverrides } from '../render/buildPreview';

type Options = {
  /** Uit (bouwlab): geen voortgang, de kaart toont gewoon de opgeslagen fases. */
  enabled: boolean;
  map: StadMap;
  storageKey: string;
  /** Kaart na afronden of vroeg stoppen; geen stap in ongedaan maken. */
  onMap: (map: StadMap) => void;
};

/** Kort kenmerk van een kaart, zodat de weergave alleen verandert als er echt iets veranderde. */
function signature(map: StadMap): string {
  let s = `${map.cells.size}`;
  for (const item of map.items.values()) s += `|${item.id}:${item.stage ?? ''}`;
  for (const [k, c] of map.cells) if (c.stump) s += `|s${k}`;
  return s;
}

export function useRest({ enabled, map, storageKey, onMap }: Options) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [planning, setPlanning] = useState<PlanTool | null>(null);
  const mapRef = useRef(map);
  const progressRef = useRef(progress);
  useEffect(() => {
    mapRef.current = map;
    progressRef.current = progress;
  }, [map, progress]);

  // laden; een ronde die verliep terwijl de app dicht was wordt meteen afgerekend
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    AsyncStorage.getItem(storageKey)
      .catch(() => null)
      .then((text) => {
        if (!live) return;
        const r = settle(deserializeProgress(text), mapRef.current, Date.now());
        if (r.settled) onMap(r.map);
        setProgress(r.progress);
      });
    return () => {
      live = false;
    };
    // eenmalig per kaartsleutel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, enabled]);

  // bewaren bij elke wijziging
  useEffect(() => {
    if (progress) AsyncStorage.setItem(storageKey, serializeProgress(progress)).catch(() => undefined);
  }, [progress, storageKey]);

  // klok tijdens een ronde; afrekenen zodra de tijd om is
  const round = progress?.round ?? null;
  useEffect(() => {
    if (!round) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      const p = progressRef.current;
      if (!p) return;
      const r = settle(p, mapRef.current, t);
      if (!r.settled) return;
      progressRef.current = r.progress;
      onMap(r.map);
      setProgress(r.progress);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [round, onMap]);

  // tijdens het rusten: de kaart zoals de bewoners hem nu hebben (alleen weergave)
  const live = progress?.round ? liveWork(progress, map, now) : null;
  const liveSig = live ? signature(live.map) : '';
  const [shown, setShown] = useState<{ sig: string; map: StadMap } | null>(null);
  if (live && shown?.sig !== liveSig) setShown({ sig: liveSig, map: live.map });
  if (!live && shown) setShown(null);
  const displayMap = live && shown ? shown.map : map;
  const blueprints: readonly Blueprint[] = live ? live.queue : progress?.blueprints ?? [];

  // vuur en houtstapel volgen de ronde
  const wood = Math.floor(live?.wood ?? progress?.wood ?? 0);
  useEffect(() => {
    if (!progress) return;
    const stages = new Map<string, number>();
    for (const item of displayMap.items.values()) {
      if (item.type === 'kampvuur') stages.set(item.id, fireStage(progress.round, now));
      if (item.type === 'houtstapel') stages.set(item.id, pileStage(wood));
    }
    setStageOverrides(stages);
  }, [displayMap, progress, now, wood]);
  useEffect(() => () => setStageOverrides(new Map()), []);

  const start = useCallback((minutes: number, fast: boolean) => {
    setPlanning(null);
    setNow(Date.now());
    setProgress((p) => (p ? startRound(p, Date.now(), minutes, fast ? 1 : 60) : p));
  }, []);
  const stop = useCallback(() => {
    const p = progressRef.current;
    if (!p?.round) return;
    const r = stopRound(p, mapRef.current, Date.now());
    progressRef.current = r.progress;
    if (r.map !== mapRef.current) onMap(r.map);
    setProgress(r.progress);
  }, [onMap]);
  const dismissResult = useCallback(() => setProgress((p) => (p ? { ...p, result: null } : p)), []);

  /** Tik op de kaart tijdens het inplannen: schaduw neerzetten, of weghalen als er al een staat. */
  const planAt = useCallback(
    (h: Hex, rotation: number): string | null => {
      const p = progressRef.current;
      if (!p || !planning || p.round) return null;
      const existing = blueprintAt(mapRef.current, p.blueprints, h);
      if (existing && !(existing.kind === 'kappen' && planning.kind !== 'kappen')) {
        setProgress({ ...p, blueprints: removeBlueprint(p.blueprints, existing.id) });
        return null;
      }
      const bp = blueprintFor(planning, h, rotation, `b${p.nextBlueprint}`, mapRef.current);
      const res = addBlueprint(mapRef.current, p.blueprints, bp);
      if ('reason' in res) return res.reason;
      setProgress({ ...p, blueprints: res.queue, nextBlueprint: p.nextBlueprint + 1 });
      return null;
    },
    [planning],
  );
  const remove = useCallback((id: string) => setProgress((p) => (p ? { ...p, blueprints: removeBlueprint(p.blueprints, id) } : p)), []);
  const forward = useCallback((id: string) => setProgress((p) => (p ? { ...p, blueprints: moveForward(p.blueprints, id) } : p)), []);

  return {
    progress,
    now,
    /** De kaart om te tekenen: tijdens het rusten met wat er al af is. */
    displayMap,
    /** Schaduwen die nog niet af zijn (tijdens het rusten met hun voortgang). */
    blueprints,
    /** Per ploeg de schaduw waaraan hij nu werkt (null = bij het vuur). */
    assigned: live?.assigned ?? [],
    wood,
    planning,
    setPlanning,
    planAt,
    remove,
    forward,
    start,
    stop,
    dismissResult,
  };
}

export type RestControls = ReturnType<typeof useRest>;
