/**
 * Rusten in de app: voortgang laden en bewaren, schaduwen inplannen, de ronde bijhouden
 * en afrekenen, en tijdens het rusten tonen wat er op de kaart gebeurt.
 * De regels zelf staan in core/rest.ts en core/tasks.ts.
 */
import { celebrate, type Story } from '../core/village';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Hex, hex, hexKey } from '../core/hex';
import { StadMap } from '../core/map';
import { applyFood, fireMinutes, needsOf, passMinutes } from '../core/needs';
import { Progress, loadCampProgress, fireStage, liveWork, roundFraction, serializeProgress, settle, startRound, stopRound } from '../core/rest';
import { Blueprint, PlanTool, addBlueprint, blueprintAt, blueprintFor, moveForward, removeBlueprint, validSpots } from '../core/tasks';
import { setStageOverrides } from '../render/buildPreview';
import { WorkTarget, setWorkManaged } from '../render/work';
import type { Tool } from './sandbox';

/**
 * Gereedschap van de kaart bij het inplannen. De voorvertoning tekenen we zelf (render/Blueprints.tsx);
 * alleen paden gebruiken het penseel, zodat je ze kunt slepen.
 */
export function previewTool(plan: PlanTool | null): Tool {
  if (plan?.kind === 'pad') return { kind: 'pad' };
  if (plan?.kind === 'grond') return { kind: plan.ground };
  return { kind: 'kijk' };
}

/** Gereedschap waarmee je meerdere tegels tegelijk kiest voordat je bevestigt. */
const MULTI: readonly PlanTool['kind'][] = ['kappen', 'pad', 'grond', 'planten', 'verkennen'];

export type Pending = { readonly bp: Blueprint; readonly reason: string | null };

type Options = {
  /** Uit (bouwlab): geen voortgang, de kaart toont gewoon de opgeslagen fases. */
  enabled: boolean;
  testCamp?: boolean;
  map: StadMap;
  storageKey: string;
  /** Kaart na afronden of vroeg stoppen; geen stap in ongedaan maken. */
  onMap: (map: StadMap) => void;
  /** Het plangereedschap verandert (voor de voorvertoning onder de vinger). */
  onPlanning?: (tool: PlanTool | null) => void;
};

/** Kort kenmerk van een kaart, zodat de weergave alleen verandert als er echt iets veranderde. */
function signature(map: StadMap): string {
  let s = `${map.cells.size}`;
  for (const item of map.items.values()) s += `|${item.id}:${item.stage ?? ''}`;
  for (const [k, c] of map.cells) if (c.stump) s += `|s${k}`;
  return s;
}

export function useRest({ enabled, testCamp = false, map, storageKey, onMap, onPlanning }: Options) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [planning, setPlanningState] = useState<PlanTool | null>(null);
  // kiezen → voorvertoning → bevestigen: wat je net aantikte, en welke vaste schaduw geselecteerd is
  const [pending, setPending] = useState<readonly Blueprint[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const setPlanning = useCallback(
    (tool: PlanTool | null) => {
      setPlanningState(tool);
      setPending([]);
      setSelected(null);
      onPlanning?.(tool);
    },
    [onPlanning],
  );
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
        // geen wachtrij meer: alleen rusten voor energie; oude schaduwen vervallen
        const saved = { ...loadCampProgress(text, testCamp), blueprints: [] };
        const r = settle(saved, mapRef.current, Date.now());
        if (r.settled) onMap(r.map);
        setProgress(r.progress);
      });
    return () => {
      live = false;
    };
    // eenmalig per kaartsleutel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey, enabled, testCamp]);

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
  // buiten een ronde loopt de klok rustig mee (voor "klaar om 14:35")
  useEffect(() => {
    if (round) return;
    const id = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(id);
  }, [round]);

  // tijdens het rusten: de kaart zoals de bewoners hem nu hebben (alleen weergave)
  const live = progress?.round ? liveWork(progress, map, now) : null;
  const liveSig = live ? signature(live.map) : '';
  // opnieuw als de bewoners iets afmaken, én als je zelf iets aan de kaart verandert (pad, knippen, klus)
  const [shown, setShown] = useState<{ sig: string; map: StadMap; base: StadMap } | null>(null);
  if (live && (shown?.sig !== liveSig || shown.base !== map)) setShown({ sig: liveSig, map: live.map, base: map });
  if (!live && shown) setShown(null);
  const displayMap = live && shown ? shown.map : map;
  const blueprints: readonly Blueprint[] = live ? live.queue : progress?.blueprints ?? [];

  // waar de (eerste) ploeg nu werkt: de bewoners lopen erheen (render/work.ts)
  const job = live?.assigned[0] ? live.queue.find((b) => b.id === live.assigned[0]) : undefined;
  const jobKey = job ? `${job.id}:${job.site ?? ''}` : null;
  const [work, setWork] = useState<WorkTarget | null>(null);
  if ((work?.key ?? null) !== jobKey) setWork(job && jobKey ? { key: jobKey, site: hex(job.q, job.r), item: job.site } : null);
  useEffect(() => {
    setWorkManaged(enabled);
    return () => setWorkManaged(false);
  }, [enabled]);

  const elapsed = round ? round.minutes * roundFraction(round, now) : 0;
  const simulation = progress ? passMinutes(needsOf(progress), map, elapsed) : null;
  const needs = simulation?.needs ?? null;
  const litAt = simulation?.litAt ?? 0;
  // Alleen hele producten tekenen. Een maaltijd verandert geen lopende wandelroute.
  const stockKey = JSON.stringify(simulation?.changes ?? []);
  const stockMap = useMemo(() => applyFood(displayMap, JSON.parse(stockKey)), [displayMap, stockKey]);

  const campBreak = useCallback(() => {
    const p = progressRef.current, current = mapRef.current;
    if (!p || p.round || !fireMinutes(current)) return;
    const before = needsOf(p);
    const result = passMinutes(before, current, 1, true);
    if (!result.needs.people.some((person, i) => person.fullness !== before.people[i].fullness ||
        person.warmth !== before.people[i].warmth)) return;
    const next = { ...p, needs: { people: result.needs.people } };
    progressRef.current = next;
    setProgress(next);
    return result.changes;
  }, []);

  // vuur en houtstapel volgen de ronde
  const wood = Math.floor(live?.wood ?? progress?.wood ?? 0);
  useEffect(() => {
    if (!progress) return;
    const stages = new Map<string, number>();
    for (const item of displayMap.items.values()) {
      if (item.type === 'kampvuur') stages.set(item.id, fireStage(progress.round, now, fireMinutes(displayMap), litAt));

    }
    setStageOverrides(stages);
  }, [displayMap, progress, now, wood, litAt]);
  useEffect(() => () => setStageOverrides(new Map()), []);

  const start = useCallback(
    /** `secondsPerMinute`: 60 = echt, 1 = test (1 minuut = 1 s), 1/60 = test (1 uur = 1 s). */
    (minutes: number, secondsPerMinute = 60) => {
      setPlanning(null);
      setNow(Date.now());
      setProgress((p) => (p ? startRound(p, Date.now(), minutes, secondsPerMinute) : p));
    },
    [setPlanning],
  );
  const stop = useCallback(() => {
    const p = progressRef.current;
    if (!p?.round) return;
    const r = stopRound(p, mapRef.current, Date.now());
    progressRef.current = r.progress;
    if (r.map !== mapRef.current) onMap(r.map);
    setProgress(r.progress);
  }, [onMap]);
  const recordStory = useCallback((story: Story, date: Date) => {
    const currentMap = mapRef.current;
    setProgress(p => p ? celebrate(p, currentMap, story, date) : p);
  }, []);
  const dismissResult = useCallback(() => setProgress((p) => (p ? { ...p, result: null } : p)), []);

  /**
   * Tik (of sleep) op de kaart tijdens het inplannen. Op een vaste schaduw: selecteren.
   * Anders komt er een voorvertoning bij (of gaat er weer af); pas `confirm` zet ze in de rij.
   * Geeft een reden als het hier niet kan.
   */
  const planAt = useCallback(
    (h: Hex): string | null => {
      const p = progressRef.current;
      if (!p || !planning || p.round) return null;
      const existing = blueprintAt(mapRef.current, p.blueprints, h);
      const k = hexKey(h);
      const mine = pending.find((b) => hexKey(hex(b.q, b.r)) === k);
      if (mine) {
        // slepen over je eigen pad laat het liggen; tikken haalt de voorvertoning weg
        if (planning.kind !== 'pad' && planning.kind !== 'grond') setPending(pending.filter((b) => b !== mine));
        return null;
      }
      if (existing && !(existing.kind === 'kappen' && planning.kind !== 'kappen')) {
        if ((planning.kind === 'pad' || planning.kind === 'grond') && existing.kind === planning.kind) return null;
        setPending([]);
        setSelected(existing.id);
        return null;
      }
      setSelected(null);
      const bp = blueprintFor(planning, h, turn, `b${p.nextBlueprint + pending.length}`, mapRef.current);
      if (!MULTI.includes(planning.kind)) {
        setPending([bp]);
        return null;
      }
      const res = addBlueprint(mapRef.current, [...p.blueprints, ...pending], bp);
      if ('reason' in res) return res.reason;
      setPending([...pending, bp]);
      return null;
    },
    [planning, pending, turn],
  );

  /** Voorvertoning met per schaduw of hij kan (een gebouw kan rood staan tot je hem verplaatst). */
  const checked: Pending[] = [];
  if (progress && pending.length) {
    let queue: readonly Blueprint[] = progress.blueprints;
    for (const bp of pending) {
      const res = addBlueprint(map, queue, bp);
      if ('queue' in res) queue = res.queue;
      checked.push({ bp, reason: 'reason' in res ? res.reason : null });
    }
  }

  const confirm = useCallback(() => {
    const p = progressRef.current;
    if (!p || !pending.length) return;
    let queue = p.blueprints;
    let next = p.nextBlueprint;
    for (const bp of pending) {
      const res = addBlueprint(mapRef.current, queue, { ...bp, id: `b${next}` });
      if ('queue' in res) {
        queue = res.queue;
        next += 1;
      }
    }
    setProgress({ ...p, blueprints: queue, nextBlueprint: next });
    setPending([]);
  }, [pending]);
  const cancelPending = useCallback(() => setPending([]), []);
  const rotatePending = useCallback(() => {
    setTurn((t) => (t + 1) % 6);
    setPending((list) => list.map((b) => (b.kind === 'bouwen' ? { ...b, rotation: (b.rotation + 1) % 6 } : b)));
  }, []);

  /** Energie uitgeven (of met een negatief getal teruggeven, bij ongedaan maken). */
  const spend = useCallback((n: number) => {
    setProgress((p) => (p ? { ...p, energy: Math.max(0, (p.energy ?? 0) - n) } : p));
  }, []);
  const remove = useCallback((id: string) => {
    setSelected(null);
    setProgress((p) => (p ? { ...p, blueprints: removeBlueprint(p.blueprints, id) } : p));
  }, []);
  const forward = useCallback((id: string) => setProgress((p) => (p ? { ...p, blueprints: moveForward(p.blueprints, id) } : p)), []);

  // geldige plekken voor het gekozen gereedschap lichten zacht op
  const queueForSpots = progress?.blueprints;
  const spots = useMemo(
    () => (planning && queueForSpots ? validSpots(map, [...queueForSpots, ...pending], planning, turn) : []),
    [planning, queueForSpots, pending, map, turn],
  );

  return {
    stockMap,
    campBreak,
    recordStory,
    progress,
    now,
    /** Honger, warmte en eten van nu (core/needs.ts). */
    needs,
    /** De kaart om te tekenen: tijdens het rusten met wat er al af is. */
    displayMap,
    /** Schaduwen die nog niet af zijn (tijdens het rusten met hun voortgang). */
    blueprints,
    /** Per ploeg de schaduw waaraan hij nu werkt (null = bij het vuur). */
    assigned: live?.assigned ?? [],
    /** De taak van de eerste ploeg, voor de lopende bewoners. */
    work,
    wood,
    planning,
    setPlanning,
    planAt,
    spend,
    energy: progress?.energy ?? 0,
    /** Voorvertoning die nog bevestigd moet worden. */
    pending: checked,
    confirm,
    cancelPending,
    rotatePending,
    /** Geselecteerde vaste schaduw. */
    selected,
    select: setSelected,
    /** Tegels waar het gekozen gereedschap kan. */
    spots,
    remove,
    forward,
    start,
    stop,
    dismissResult,
  };
}

export type RestControls = ReturnType<typeof useRest>;
