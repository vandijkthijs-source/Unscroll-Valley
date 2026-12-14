import { startAssembly, startBuildPreview } from './src/render/buildPreview';
import { Discoveries, type Discovery } from './src/ui/BuildDock';
import { buildPrerequisite, opensPlans, planName } from './src/core/rest';
import { useVillage } from './src/state/useVillage';
import { familyHome, autumn } from './src/core/village';
import { VillageScene } from './src/render/VillageScene';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { isTree, type Cut, type TreeSite } from './src/core/forest';
import { Hex } from './src/core/hex';
import type { Orders } from './src/render/Walkers';
import { StadMap, def, isReady, itemAt } from './src/core/map';
import { forestCamp, growCamp } from './src/core/starter';
import { CameraController } from './src/render/camera';
import { Canvas } from './src/render/Canvas3D';
import { PALETTE } from './src/render/palette';
import { Scene, WebFrameMeter } from './src/render/Scene';
import { Action, Tool, initialState, pathPlan, reducer } from './src/state/sandbox';
import { AUTOSAVE_KEY, loadMap, saveMap } from './src/state/storage';
import { useRest } from './src/state/useRest';
import { MapMenu } from './src/ui/MapMenu';
import { TopBar } from './src/ui/TopBar';
import { ToolPanel } from './src/ui/ToolPanel';
import { Toast } from './src/ui/Toast';
import { RestPanel } from './src/ui/RestPanel';
import { Workbench } from './src/ui/Workbench';
import { StockSummary } from './src/ui/Stock';
import { ENERGIE, formatTime, removeCost, tileCost, toolCost } from './src/state/energy';
import { nextSite, nextUpgrade } from './src/state/building';
import { arrivedAt, crewState } from './src/render/work';

/** Hoe snel de bewoners een bouwfase afmaken. */
const BUILD_STEP_MS = 1800;
/** Dorpsverhalen (core/village.ts: avondeten, bloemen, grote vis, brood, herfst, feest, baby). Voorlopig uit. */
const VILLAGE_EVENTS = false;
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SelectionBar } from './src/ui/SelectionBar';
import { PersonCard } from './src/ui/PersonCard';
import { ModeBar, TileBar, actionCost } from './src/ui/TileBar';
import { Confirm } from './src/ui/Confirm';
import { doomed, nextJob } from './src/core/jobs';
import { asleep, minuteOfDay, parseClock, setClockOverride } from './src/core/day';
import { BALANS } from './src/core/tasks';
import type { Outing } from './src/core/agenda';
import { useAgenda } from './src/state/useAgenda';
import { Agenda } from './src/ui/Agenda';
import { BEHOEFTEN } from './src/core/needs';
import { personAt, selectPerson, selectedPerson, subscribePerson } from './src/render/people';
import { TouchLayer } from './src/ui/TouchLayer';
import { UI } from './src/ui/theme';

const PANEL_HEIGHT = 196;
const campWeb = Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('boskamp') === '1';
const showFps = Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('fps') === '1';
// De testkaart heeft een eigen saldo en eigen vrijgespeelde bouwplannen.
const testParam = campWeb ? new URLSearchParams(window.location.search).get('test') : null;
const testCamp = campWeb && (testParam === '1' || (__DEV__ && testParam !== '0'));
const saveKey = testCamp ? 'stadje:boskamp:test:v1' : campWeb ? 'stadje:boskamp:v3' : AUTOSAVE_KEY;
/** Testen: /?boskamp=1&nieuw=1 begint altijd vers bij het kampvuur, zonder opslag of rustvoortgang. */
const freshStart = campWeb && new URLSearchParams(window.location.search).get('nieuw') === '1';
// testen: &klok=23:30 zet de dorpsklok vast (licht, slapen)
if (campWeb) setClockOverride(parseClock(new URLSearchParams(window.location.search).get('klok')));

function Sandbox({ initialMap, note }: { initialMap: StadMap; note: string | null }) {
  const insets = useSafeAreaInsets();
  const [ceiling, setCeiling] = useState(2);
  const [fps, setFps] = useState(0);
  const onSample = useCallback((rate: number, limit: number) => {
    if (showFps) setFps(rate);
    setCeiling(limit);
  }, []);
  const [state, dispatch] = useReducer(reducer, initialMap, (map) => {
    const s = { ...initialState(map, !campWeb), bounded: campWeb };
    return note ? reducer(s, { type: 'message', text: note, kind: 'info' }) : s;
  });
  useEffect(() => {
    if (!state.construction) return;
    if (campWeb) startAssembly(state.construction);
    else startBuildPreview(state.construction);
  }, [state.construction, campWeb]);
  const [hover, setHover] = useState<Hex | null>(null);
  const [discovery, setDiscovery] = useState<Discovery>();
  const [dockHeight, setDockHeight] = useState(212);
  useEffect(() => {
    if (!discovery) return;
    const id = setTimeout(() => setDiscovery(undefined), 2600);
    return () => clearTimeout(id);
  }, [discovery]);
  const [building, setBuilding] = useState(!campWeb);
  const [menu, setMenu] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'bewaard' | 'bezig' | 'fout'>('bewaard');
  const controller = useMemo(() => new CameraController(), []);
  const fitted = useRef(false);

  const [command, setCommand] = useState<Orders['command']>(null);
  const finishOrder = useCallback((error?: string) => {
    setCommand(null);
    if (error && !campWeb) dispatch({ type: 'message', text: error });
  }, []);

  // automatisch bewaren, kort na de laatste wijziging
  useEffect(() => {
    setSaveState('bezig');
    const t = setTimeout(() => {
      saveMap(saveKey, state.map).then(
        () => setSaveState('bewaard'),
        () => setSaveState('fout'),
      );
    }, 600);
    return () => clearTimeout(t);
  }, [state.map]);

  const onLayout = useCallback(
    (w: number, h: number) => {
      controller.setSize(w, h);
      if (!fitted.current && w > 0) {
        controller.openMap(state.map);
        fitted.current = true;
      }
    },
    [controller, state.map],
  );

  const setTool = useCallback((tool: Tool) => dispatch({ type: 'tool', tool }), []);
  const onApply = useCallback((at: Hex) => dispatch({ type: 'apply', at }), []);
  const onStrokeStart = useCallback(() => dispatch({ type: 'strokeStart' }), []);
  const onStrokeEnd = useCallback(() => dispatch({ type: 'strokeEnd' }), []);
  const dismiss = useCallback(() => dispatch({ type: 'dismissMessage' }), []);
  const onRotatePreview = useCallback(() => dispatch({ type: 'rotatePlacement' }), []);
  const undoRef = useRef(() => dispatch({ type: 'undo' }));
  const redoRef = useRef(() => dispatch({ type: 'redo' }));
  const selectedRef = useRef(state.selected);
  useEffect(() => {
    selectedRef.current = state.selected;
  }, [state.selected]);

  // sneltoetsen op het web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redoRef.current();
        else undoRef.current();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redoRef.current();
      } else if (!mod && e.key.toLowerCase() === 'r') {
        // eerst het geselecteerde item, anders de voorvertoning
        const steps = e.shiftKey ? -1 : 1;
        dispatch(selectedRef.current ? { type: 'rotateSelected', steps } : { type: 'rotatePlacement', steps });
      } else if (!mod && (e.key.toLowerCase() === 'q' || e.key.toLowerCase() === 'e')) {
        controller.rotateAt(controller.width / 2, controller.height / 2, ((e.key.toLowerCase() === 'q' ? 1 : -1) * Math.PI) / 12);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedRef.current) {
        dispatch({ type: 'removeSelected' });
      } else if (e.key === 'Escape') {
        dispatch(selectedRef.current ? { type: 'deselect' } : { type: 'tool', tool: { kind: 'kijk' } });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controller]);

  // rusten en progressie: alleen in het startscenario (boskamp); het bouwlab blijft vrij bouwen
  const onProgressMap = useCallback((map: StadMap) => dispatch({ type: 'progressMap', map }), []);
  const rest = useRest({
    enabled: campWeb,
    testCamp,
    map: state.map,
    storageKey: `${saveKey}:rust`,
    onMap: onProgressMap,
  });

  // Bouwen met energie (boskamp): elke wijziging aan de kaart kost energie, ongedaan maken geeft hem terug.
  // We rekenen de stap eerst zelf uit met de reducer, zodat we weten of de kaart verandert.
  const live = useRef(state);
  useEffect(() => {
    live.current = state;
  }, [state]);
  const energyLeft = useRef(rest.energy);
  useEffect(() => {
    energyLeft.current = rest.energy;
  }, [rest.energy]);
  const costs = useRef({ undo: [] as number[], redo: [] as number[], stroke: 0, inStroke: false });
  const { spend } = rest;
  const paid = useCallback(
    (action: Action, cost: number) => {
      const before = live.current;
      const after = reducer(before, action);
      if (after.map !== before.map) {
        if (cost > energyLeft.current) {
          dispatch({ type: 'message', text: `Te weinig focustijd: ⏳ ${formatTime(cost)} nodig. Focus om meer te sparen.` });
          return;
        }
        energyLeft.current -= cost;
        if (cost) spend(cost);
        const c = costs.current;
        c.redo = [];
        if (c.inStroke) c.stroke += cost;
        else c.undo.push(cost);
      }
      live.current = after;
      dispatch(action);
    },
    [spend],
  );
  const onMapTap = useCallback((at: Hex) => {
    const { tool, map } = live.current;
    // pad aanleggen: elke nieuwe tegel in de lijn kost een pad
    if (tool.kind === 'padleg') {
      const plan = pathPlan(map, tool.from, at);
      return paid({ type: 'apply', at }, 'newTiles' in plan ? plan.newTiles * ENERGIE.pad : 0);
    }
    const missing = tool.kind === 'item' && buildPrerequisite(tool.type, map);
    if (missing) {
      dispatch({ type: 'message', text: `Bouw eerst een ${planName(missing).toLowerCase()}.` });
      return;
    }
    const before = map;
    paid({ type: 'apply', at }, toolCost(tool));
    // één keer neerzetten, dan rondkijken met het nieuwe gebouw geselecteerd: niet per ongeluk nog een
    if (tool.kind === 'item' && live.current.map !== before) {
      dispatch({ type: 'endPlacing' });
      const opened = opensPlans(tool.type, before);
      if (opened.length) setDiscovery({ at, types: opened });
    }
  }, [paid]);
  // bewoners aantikken (alleen bij rondkijken): kaartje met honger en warmte
  const person = useSyncExternalStore(subscribePerson, selectedPerson);
  const onTapPoint = useCallback((x: number, y: number) => {
    if (live.current.tool.kind !== 'kijk') return false;
    const id = personAt(controller, x, y);
    selectPerson(id);
    if (id === null) return false;
    dispatch({ type: 'deselect' });
    return true;
  }, [controller]);
  const onEnergyStrokeStart = useCallback(() => {
    costs.current.inStroke = true;
    costs.current.stroke = 0;
    dispatch({ type: 'strokeStart' });
  }, []);
  const onEnergyStrokeEnd = useCallback(() => {
    const c = costs.current;
    c.inStroke = false;
    if (c.stroke > 0) c.undo.push(c.stroke);
    c.stroke = 0;
    dispatch({ type: 'strokeEnd' });
  }, []);
  // geschiedenis van voor het bouwen (of na afronden van een rustronde) kun je niet ongedaan maken
  if (campWeb && state.past.length === 0 && costs.current.undo.length) costs.current.undo = [];
  const undo = useCallback(() => {
    if (!campWeb) return dispatch({ type: 'undo' });
    const cost = costs.current.undo.pop();
    if (cost === undefined) return;
    costs.current.redo.push(cost);
    spend(-cost);
    energyLeft.current += cost;
    dispatch({ type: 'undo' });
  }, [spend]);
  const redo = useCallback(() => {
    if (!campWeb) return dispatch({ type: 'redo' });
    const cost = costs.current.redo.pop();
    if (cost === undefined) return;
    if (cost > energyLeft.current) {
      costs.current.redo.push(cost);
      return dispatch({ type: 'message', text: `Te weinig focustijd: ⏳ ${formatTime(cost)} nodig.` });
    }
    costs.current.undo.push(cost);
    spend(cost);
    energyLeft.current -= cost;
    dispatch({ type: 'redo' });
  }, [spend]);
  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
  }, [undo, redo]);
  const resting = !!rest.progress?.round;

  // Dagritme (core/day.ts): tot middernacht werken, dan slapen in hun huisje tot 07:00.
  const [clock, setClock] = useState(() => minuteOfDay());
  useEffect(() => {
    const t = setInterval(() => setClock(minuteOfDay()), 15000);
    return () => clearInterval(t);
  }, []);
  const sleeping = campWeb && asleep(clock);
  const house = sleeping ? [...state.map.items.values()].find(i => (BALANS.bewonersPerHuis[i.type] ?? 0) > 0 && isReady(i)) : undefined;
  const houseId = house?.id;
  const houseQ = house?.anchor.q;
  const houseR = house?.anchor.r;
  const sleepWork = useMemo(
    () => (houseId && houseQ !== undefined && houseR !== undefined ? { key: `slapen:${houseId}`, site: { q: houseQ, r: houseR }, item: houseId } : null),
    [houseId, houseQ, houseR],
  );
  const campfire = sleeping && !house ? [...state.map.items.values()].find(i => i.type === 'kampvuur') : undefined;
  const sleepAt = sleeping ? (house?.anchor ?? campfire?.anchor ?? null) : null;

  // Bouwen: de bewoners lopen naar de bouwplek en bouwen hem fase voor fase af (ook bij uitbouwen).
  const site = campWeb && !resting && !sleeping ? nextSite(state.map) : undefined;
  const siteId = site?.id;
  const siteQ = site?.anchor.q;
  const siteR = site?.anchor.r;
  const buildWork = useMemo(
    () => (siteId !== undefined && siteQ !== undefined && siteR !== undefined ? { key: `bouw:${siteId}`, site: { q: siteQ, r: siteR }, item: siteId } : null),
    [siteId, siteQ, siteR],
  );
  useEffect(() => {
    if (!siteId) return;
    const since = Date.now();
    const timer = setInterval(() => {
      // pas bouwen als ze er zijn; kunnen ze er niet komen, dan na even wachten toch
      if (crewState(siteId) === 'hier' || Date.now() - since > 20000) dispatch({ type: 'buildStep', id: siteId });
    }, BUILD_STEP_MS);
    return () => clearInterval(timer);
  }, [siteId]);
  // Klussen (core/jobs.ts): weghalen en tegels veranderen doen de bewoners zelf. Een boom kappen ze
  // met de houtkap-animatie; een gebouw breken ze fase voor fase af; de rest doen ze ter plekke.
  // klussen doen ze ook tijdens het focussen (alleen 's nachts niet)
  const job = campWeb && !sleeping && !site ? nextJob(state.map) : undefined;
  const jobItem = job?.kind === 'weg' ? itemAt(state.map, job.at) : undefined;
  const fellType = jobItem && isTree(jobItem.type) ? jobItem.type : undefined;
  const jobQ = job?.at.q;
  const jobR = job?.at.r;
  const fellRot = jobItem?.rotation ?? 0;
  // één tekstsleutel, zodat de houtkap-animatie alleen bij een andere boom opnieuw begint
  const fellKey = fellType && jobQ !== undefined && jobR !== undefined ? `${fellType}|${jobQ}|${jobR}|${fellRot}` : '';
  const fell = useMemo<TreeSite | undefined>(() => {
    if (!fellKey) return undefined;
    const [type, q, r, rotation] = fellKey.split('|');
    return { type: type as TreeSite['type'], anchor: { q: Number(q), r: Number(r) }, rotation: Number(rotation) };
  }, [fellKey]);
  const tearDown = jobItem && !fellType && def(jobItem).work && def(jobItem).stages ? jobItem.id : undefined;
  const jobKey = job && !fellType ? `klus:${job.kind}:${jobQ},${jobR}` : undefined;
  const jobWork = useMemo(
    () => (jobKey && jobQ !== undefined && jobR !== undefined ? { key: jobKey, site: { q: jobQ, r: jobR }, item: tearDown } : null),
    [jobKey, jobQ, jobR, tearDown],
  );
  useEffect(() => {
    if (!jobKey || jobQ === undefined || jobR === undefined) return;
    const since = Date.now();
    const timer = setInterval(() => {
      // pas werken als ze er zijn; kunnen ze er niet komen, dan na even wachten toch
      const here = tearDown ? crewState(tearDown) === 'hier' : arrivedAt(jobKey);
      if (here || Date.now() - since > 20000) dispatch({ type: 'workJob', at: { q: jobQ, r: jobR } });
    }, BUILD_STEP_MS);
    return () => clearInterval(timer);
  }, [jobKey, jobQ, jobR, tearDown]);
  const [askBaby, setAskBaby] = useState(false);
  const life = rest.progress?.village;
  const { sites, story, play } = useVillage(state.map, campWeb && VILLAGE_EVENTS ? rest.progress : null, clock,
    !!(command || site || job || building || menu || askBaby), rest.recordStory, dispatch);
  const flowerWork = story === 'flowers' && sites.home ? { key: 'bloemen:' + sites.home.id, site: sites.home.anchor } : null;
  const chosen = state.selected ? state.map.items.get(state.selected) : undefined;
  const canBaby = !!chosen && familyHome(chosen) && !doomed(state.map, chosen.id) && !life?.baby;
  const [demo, setDemo] = useState<{ tree: TreeSite; planting: boolean; map: StadMap } | null>(null);
  const [seenCut, setSeenCut] = useState<Cut>();
  const recap = rest.progress?.result?.cuts?.[0];
  const manual = demo?.map === state.map && !resting ? demo : undefined;
  const planted = !resting && !recap ? state.planting : undefined;
  const felling = !manual && !planted ? fell : undefined;
  const tree = manual?.tree ?? planted ?? felling ?? (recap !== seenCut ? recap : undefined);
  const busy = !!(sleeping || command || tree || job || site || story || askBaby || rest.work);
  const { campBreak } = rest;
  const fishFull = command?.order === 'Vissen' &&
    (rest.stockMap.items.get(command.id)?.food?.vis ?? 0) >= BEHOEFTEN.maxVisPerKraam;
  useEffect(() => {
    if (fishFull) finishOrder();
  }, [fishFull, finishOrder]);
  useEffect(() => {
    if (!campWeb || resting || busy) return;
    const timer = setInterval(() => {
      const changes = campBreak();
      if (changes?.length) dispatch({ type: 'meal', changes });
    }, 2000);
    return () => clearInterval(timer);
  }, [busy, resting, campBreak]);
  const startOuting = useCallback(({ order, id, solo }: Outing) => {
    if (order === 'Bakken') {
      setCommand({ order, id, deliver: stall => dispatch({ type: 'deliverBread', id, stall, quiet: true }) });
    } else if (order === 'Graan') {
      setCommand({ order, id, grow: stage => dispatch({ type: 'growGrain', id, stage }),
        deliver: stall => dispatch({ type: 'deliverGrain', id, stall, quiet: true }) });
    } else {
      setCommand({ order, id, solo, deliver: resting ? () => undefined :
        () => dispatch({ type: 'catchFish', id, quiet: true, amount: solo ? 1 : 2 }) });
    }
  }, [resting]);
  const agenda = useAgenda(rest.stockMap, campWeb && !!rest.progress, !busy, resting, startOuting);
  const [restHeight, setRestHeight] = useState(60);
  const showRest = campWeb && !building && !!rest.progress;

  const bottom = (building ? PANEL_HEIGHT : showRest ? restHeight : 22) + insets.bottom;
  // het rustpaneel zweeft over de kaart: de kaart loopt eronder door
  const [restOverlap, setRestOverlap] = useState(0);
  const stageBottom = (building ? (campWeb ? 22 : PANEL_HEIGHT) : showRest ? Math.max(22, restHeight - restOverlap) : 22) + insets.bottom;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <View
        style={[styles.stage, { bottom: stageBottom - 22 }]}
        onLayout={(e) => onLayout(e.nativeEvent.layout.width, e.nativeEvent.layout.height)}
      >
        <Canvas shadows flat dpr={[Math.min(1, ceiling), ceiling]} gl={{ antialias: true, localClippingEnabled: true }} style={StyleSheet.absoluteFill}>
          {Platform.OS === 'web' && <WebFrameMeter onSample={onSample} />}
          {campWeb && (VILLAGE_EVENTS || !!life?.baby) && <VillageScene sites={sites} life={VILLAGE_EVENTS ? life : { baby: life?.baby }} story={story} />}
          <Scene
            autumn={campWeb && VILLAGE_EVENTS && autumn(new Date())}
            forest={{ tree, planting: manual?.planting ?? !!planted, mist: false, speed: manual || planted || felling ? 1 : 2, done: () => {
              if (manual) setDemo(null);
              else if (planted) dispatch({ type: 'plantingDone' });
              else if (felling) dispatch({ type: 'workJob', at: felling.anchor, finish: true });
              else setSeenCut(recap);
            } }}
            // tijdens het focussen alleen het vanzelf vissen; andere opdrachten wachten
            command={tree || sleeping || (resting && command?.order !== 'Vissen') ? null : command}
            finishOrder={finishOrder}
            map={campWeb ? rest.displayMap : state.map}
            stockMap={rest.stockMap}
            needs={rest.needs}
            moment={agenda.chatting ? agenda.moment : undefined}
            work={campWeb ? (sleeping ? sleepWork : buildWork ?? jobWork ?? flowerWork ?? rest.work) : null}
            dayNight={campWeb}
            sleepAt={sleepAt}
            controller={controller}
            tool={state.tool}
            hover={hover}
            placeRotation={state.placeRotation}
            route={state.route}
            routeFrom={state.routeFrom}
            selected={state.selected}
            tile={state.tile}
          />
        </Canvas>
        <TouchLayer
          controller={controller}
          tool={state.tool}
          onApply={campWeb ? onMapTap : onApply}
          onStrokeStart={campWeb ? onEnergyStrokeStart : onStrokeStart}
          onStrokeEnd={campWeb ? onEnergyStrokeEnd : onStrokeEnd}
          onHover={setHover}
          onRotatePreview={onRotatePreview}
          onTapPoint={campWeb ? onTapPoint : undefined}
        />
        {discovery && <Discoveries event={discovery} camera={controller} />}
        <TileBar
          controller={controller}
          map={state.map}
          tile={state.tool.kind === 'kijk' ? state.tile : null}
          safeBottom={building && campWeb ? dockHeight + 6 : showRest ? restOverlap + 8 : 0}
          priced={campWeb}
          onChange={(action) => {
            if (action === 'nieuwpad' || action === 'verder') paid({ type: 'startPath' }, actionCost(action));
            else if (action === 'knip') dispatch({ type: 'startCut' });
            else if (campWeb) paid({ type: 'queueTile', change: action }, tileCost(action));
            else dispatch({ type: 'changeTile', change: action });
          }}
        />
        <SelectionBar
          onBake={sleeping || resting || tree || command || site || job ? undefined : id => setCommand({
            order: 'Bakken', id, deliver: stall => dispatch({ type: 'deliverBread', id, stall }),
          })}
          baking={command?.order === 'Bakken' && command.id === state.selected}
          onGrain={resting || tree || command || site || job ? undefined : id => setCommand({
            order: 'Graan', id, grow: stage => dispatch({ type: 'growGrain', id, stage }),
            deliver: stall => dispatch({ type: 'deliverGrain', id, stall }),
          })}
          farming={command?.order === 'Graan' && command.id === state.selected}
          onFish={resting || tree || command ? undefined : id => setCommand({
            order: 'Vissen', id, deliver: () => dispatch({ type: 'catchFish', id }),
          })}
          fishing={command?.order === 'Vissen' && command.id === state.selected}
          onTree={resting || tree || command || job || site || sleeping ? undefined : (site, planting) => setDemo({ tree: site, planting, map: state.map })}
          controller={controller}
          map={rest.stockMap}
          selected={state.selected}
          onRotate={(steps) => dispatch({ type: 'rotateSelected', steps })}
          onStage={(steps) => dispatch({ type: 'stageSelected', steps })}
          onRemove={() => {
            const item = state.selected ? state.map.items.get(state.selected) : undefined;
            // een gebouw of brug weghalen vraagt eerst of je het zeker weet
            if (campWeb && item && ['gebouw', 'brug'].includes(def(item).category)) setConfirmRemove(item.id);
            else if (campWeb && item) paid({ type: 'queueRemove' }, removeCost(item.type));
            else dispatch({ type: 'removeSelected' });
          }}
          onMove={() => dispatch({ type: 'startMove' })}
          removeCost={campWeb && state.selected && state.map.items.get(state.selected)
            ? removeCost(state.map.items.get(state.selected)!.type) : undefined}
          stageControls={!campWeb}
          safeBottom={building && campWeb ? dockHeight + 6 : showRest ? restOverlap + 8 : 0}
          villageAction={!campWeb || !rest.progress || resting ? undefined :
            canBaby ? { label: '👶', press: () => setAskBaby(true) } :
            undefined}
          upgrade={(() => {
            const item = campWeb && state.selected ? state.map.items.get(state.selected) : undefined;
            if (!item || resting || doomed(state.map, item.id)) return undefined;
            const next = nextUpgrade(item);
            if (!next) return undefined;
            return { name: next.name, cost: next.cost, available: rest.energy,
              benefit: item.type === 'brug' ? 'Lantaarns' : item.type === 'sprokkelhut' && !life?.baby ? '+1 bed · Baby mogelijk' : '+1 bed',
              onPress: () => paid({ type: 'upgrade', id: item.id, target: next.type }, next.cost) };
          })()}
        />
      </View>

      {showFps && <View pointerEvents="none" style={[styles.fps, { top: insets.top + 68 }]}>
        <Text style={{ color: UI.paper, fontWeight: '700' }}>{fps} fps</Text>
      </View>}
      <TopBar
        compact={campWeb}
        topInset={insets.top}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={undo}
        onRedo={redo}
        onFit={() => controller.fit(state.map)}
        onMenu={() => setMenu(true)}
        saveState={saveState}
        controller={controller}
      />
      {__DEV__ && !campWeb && (
        <View style={[styles.orders, { bottom: bottom + 8 }]}>
          {campWeb && !resting && <Pressable accessibilityRole="button" style={[styles.talk, { backgroundColor: UI.ink }]}
            onPress={() => {
              if (building) setTool({ kind: 'kijk' });
              setBuilding(!building);
            }}>
            <Text style={{ color: UI.paper, fontWeight: '700' }}>{building ? 'Klaar' : 'Bouwen'}</Text>
          </Pressable>}
          {(['Praat', 'Kampvuur'] as const).map(order => (
            <Pressable key={order} accessibilityRole="button"
              accessibilityState={{ selected: command?.order === order }}
              disabled={command?.order === 'Vissen' || command?.order === 'Graan' || command?.order === 'Bakken'} onPress={() => setCommand({ order })}
              style={[styles.talk, { backgroundColor: command?.order === order ? UI.gold : UI.paper }]}>
              <Text style={{ color: UI.ink, fontWeight: '700' }}>{order}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {campWeb && rest.progress && (
        <StockSummary map={rest.stockMap} energy={rest.energy} needs={rest.needs} top={insets.top + 8}>
          {!building && person === null && !state.selected && !state.tile && state.tool.kind === 'kijk' &&
            <Agenda plan={agenda} sleeping={sleeping} site={site} job={job} jobs={state.map.jobs}
              command={command} tree={!!tree} planting={!!(manual?.planting ?? planted)} work={!!rest.work} />}
        </StockSummary>
      )}
      {campWeb && person !== null && rest.needs && (
        <PersonCard life={life} camera={controller} id={person} needs={rest.needs} map={rest.displayMap} top={insets.top + 62} onClose={() => selectPerson(null)} />
      )}
      <Toast message={state.message} onDismiss={dismiss} top={insets.top + 66} />
      <ModeBar tool={state.tool} bottom={bottom + 12} onDone={() => setTool({ kind: 'kijk' })} />
      {(() => {
        const item = confirmRemove ? state.map.items.get(confirmRemove) : undefined;
        if (!item) return null;
        return (
          <Confirm
            title={`${def(item).name} weghalen?`}
            text={`De bewoners breken het af. Dat kost ⏳ ${formatTime(removeCost(item.type))} focustijd. Met ongedaan maken krijg je die terug zolang ze nog niet klaar zijn.`}
            confirm="Weghalen"
            onCancel={() => setConfirmRemove(null)}
            onConfirm={() => {
              setConfirmRemove(null);
              if (live.current.selected !== item.id) dispatch({ type: 'deselect' });
              paid({ type: 'queueRemove' }, removeCost(item.type));
            }}
          />
        );
      })()}
      {showRest && (
        <RestPanel
          rest={rest}
          map={state.map}
          bottomInset={insets.bottom}
          onBuild={() => {
            setTool({ kind: 'kijk' });
            setBuilding(true);
          }}
          onHeight={(h, overlap) => {
            setRestHeight(Math.max(0, h - insets.bottom));
            setRestOverlap(overlap);
          }}
          onReset={() => {
            // testen: kaart en voortgang wissen, dan opnieuw laden
            AsyncStorage.multiRemove([saveKey, `${saveKey}:rust`, 'stadje:rust:minuten'])
              .catch(() => undefined)
              .then(() => {
                if (Platform.OS === 'web') window.location.reload();
              });
          }}
        />
      )}
      {building && <ToolPanel
        discovery={discovery}
        onHeight={setDockHeight}
        map={state.map}
        tool={state.tool}
        placeRotation={state.placeRotation}
        onTool={setTool}
        onRotate={() => dispatch({ type: 'rotatePlacement' })}
        bottomInset={insets.bottom}
        totalMinutes={rest.progress?.totalMinutes}
        energy={campWeb ? rest.energy : undefined}
        costOf={campWeb ? toolCost : undefined}
        tools={!campWeb}
        onDone={campWeb ? () => {
          setTool({ kind: 'kijk' });
          setBuilding(false);
        } : undefined}
      />}
      <MapMenu
        visible={menu}
        map={state.map}
        onClose={() => setMenu(false)}
        onReplace={(map, text) => {
          dispatch({ type: 'replaceMap', map, note: text });
          controller.openMap(map);
        }}
        onMessage={(text, kind) => dispatch({ type: 'message', text, kind })}
      />
      {askBaby && canBaby && !resting && <Confirm title="Een baby voor Teun en Lotte?"
        text="In het huisje is plek voor een wiegje. Wil je baby Pip verwelkomen?"
        confirm="Welkom, Pip!" onCancel={() => setAskBaby(false)}
        onConfirm={() => { setAskBaby(false); play('baby'); dispatch({ type: 'deselect' }); }} />}
    </View>
  );
}

/** Laadt de laatst bewaarde kaart; anders het boskamp. */
function Loader() {
  const [boot, setBoot] = useState<{ map: StadMap; note: string | null } | null>(null);
  useEffect(() => {
    const wipe = freshStart
      ? AsyncStorage.multiRemove([saveKey, `${saveKey}:rust`, 'stadje:rust:minuten']).catch(() => undefined).then(() => {
        // haal nieuw=1 uit het adres, zodat verversen daarna gewoon verder speelt
        const url = new URL(window.location.href);
        url.searchParams.delete('nieuw');
        window.history.replaceState(null, '', url);
      })
      : Promise.resolve();
    wipe.then(() => loadMap(saveKey))
      .catch(() => null)
      .then((res) => {
        if (res?.ok) {
          const note = res.warnings.length ? `Kaart hersteld; ${res.warnings.length} onderdelen overgeslagen.` : null;
          // oudere, kleinere boskampkaarten groeien mee tot de volle grootte
          setBoot({ map: campWeb ? growCamp(res.map) : res.map, note });
        } else if (res && !res.ok) {
          setBoot({ map: forestCamp(), note: `Bewaarde kaart onleesbaar (${res.error}) Boskamp geladen.` });
        } else {
          setBoot({ map: forestCamp(), note: campWeb ? null : 'Welkom in Stadje! Bouw je dorp rond het kampvuur.' });
        }
      });
  }, []);
  if (!boot) {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={UI.accent} />
        <Text style={styles.loading}>Stadje laden…</Text>
      </View>
    );
  }
  return <Sandbox initialMap={boot.map} note={boot.note} />;
}

const uiBench = Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ui') === '1';

export default function App() {
  // werkbank voor het rustscherm, zonder kaart (/?ui=1)
  if (uiBench) return <Workbench />;
  return (
    <SafeAreaProvider>
      <Loader key={saveKey} />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PALETTE.lucht },
  fps: { position: 'absolute', left: 12, padding: 6, backgroundColor: UI.ink, borderRadius: 8 },
  stage: { position: 'absolute', left: 0, right: 0, top: 0 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  orders: { position: 'absolute', left: 12, flexDirection: 'row', gap: 8 },
  talk: { paddingHorizontal: 18, paddingVertical: 13, borderRadius: 24 },
  loading: { color: UI.inkSoft },
});
