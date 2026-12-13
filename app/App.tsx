import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Cut, TreeSite } from './src/core/forest';
import { Hex } from './src/core/hex';
import type { Order } from './src/core/meeting';
import { StadMap } from './src/core/map';
import { forestCamp } from './src/core/starter';
import { CameraController } from './src/render/camera';
import { Canvas } from './src/render/Canvas3D';
import { PALETTE } from './src/render/palette';
import { Scene } from './src/render/Scene';
import { Tool, initialState, reducer } from './src/state/sandbox';
import { AUTOSAVE_KEY, loadMap, saveMap } from './src/state/storage';
import { useRest } from './src/state/useRest';
import { MapMenu } from './src/ui/MapMenu';
import { TopBar } from './src/ui/TopBar';
import { ToolPanel } from './src/ui/ToolPanel';
import { Toast } from './src/ui/Toast';
import { RestPanel } from './src/ui/RestPanel';
import { SelectionBar } from './src/ui/SelectionBar';
import { TouchLayer } from './src/ui/TouchLayer';
import { UI } from './src/ui/theme';

const PANEL_HEIGHT = 196;
const campWeb = Platform.OS === 'web' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('boskamp') === '1';
const saveKey = campWeb ? 'stadje:boskamp:v1' : AUTOSAVE_KEY;

function Sandbox({ initialMap, note }: { initialMap: StadMap; note: string | null }) {
  const insets = useSafeAreaInsets();
  const [state, dispatch] = useReducer(reducer, initialMap, (map) => {
    const s = initialState(map);
    return note ? reducer(s, { type: 'message', text: note, kind: 'info' }) : s;
  });
  const [hover, setHover] = useState<Hex | null>(null);
  const [building, setBuilding] = useState(!campWeb);
  const [menu, setMenu] = useState(false);
  const [saveState, setSaveState] = useState<'bewaard' | 'bezig' | 'fout'>('bewaard');
  const controller = useMemo(() => new CameraController(), []);
  const fitted = useRef(false);

  const [command, setCommand] = useState<{ order: Order } | null>(null);
  const finishOrder = useCallback((error?: string) => {
    setCommand(null);
    if (error) dispatch({ type: 'message', text: error });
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
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        dispatch({ type: 'redo' });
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
  const onPlaced = useCallback(() => dispatch({ type: 'tool', tool: { kind: 'kijk' } }), []);
  const rest = useRest({
    enabled: campWeb,
    map: state.map,
    selected: state.selected,
    storageKey: `${saveKey}:rust`,
    onMap: onProgressMap,
    onPlaced,
  });
  const resting = !!rest.progress?.round;
  const [demo, setDemo] = useState<{ tree: TreeSite; planting: boolean; map: StadMap } | null>(null);
  const [seenCut, setSeenCut] = useState<Cut>();
  const recap = rest.progress?.result?.cuts?.[0];
  const manual = demo?.map === state.map && !resting ? demo : undefined;
  const planted = !resting && !recap ? state.planting : undefined;
  const tree = manual?.tree ?? planted ?? (recap !== seenCut ? recap : undefined);
  const [restHeight, setRestHeight] = useState(260);
  const showRest = campWeb && !building && !!rest.progress;

  const bottom = (building ? PANEL_HEIGHT : showRest ? restHeight : 22) + insets.bottom;
  // het rustpaneel zweeft over de kaart: de kaart loopt eronder door
  const [restOverlap, setRestOverlap] = useState(0);
  const stageBottom = (building ? PANEL_HEIGHT : showRest ? Math.max(22, restHeight - restOverlap) : 22) + insets.bottom;

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <View
        style={[styles.stage, { bottom: stageBottom - 22 }]}
        onLayout={(e) => onLayout(e.nativeEvent.layout.width, e.nativeEvent.layout.height)}
      >
        <Canvas shadows flat dpr={[1, 2]} gl={{ antialias: true }} style={StyleSheet.absoluteFill}>
          <Scene
            forest={{ tree, planting: manual?.planting ?? !!planted, mist: campWeb, speed: manual || planted ? 1 : 2, done: () => {
              if (manual) setDemo(null);
              else if (planted) dispatch({ type: 'plantingDone' });
              else setSeenCut(recap);
            } }}
            command={command}
            finishOrder={finishOrder}
            map={state.map}
            controller={controller}
            tool={state.tool}
            hover={hover}
            placeRotation={state.placeRotation}
            route={state.route}
            routeFrom={state.routeFrom}
            selected={state.selected}
          />
        </Canvas>
        <TouchLayer
          controller={controller}
          tool={state.tool}
          onApply={onApply}
          onStrokeStart={onStrokeStart}
          onStrokeEnd={onStrokeEnd}
          onHover={setHover}
          onRotatePreview={onRotatePreview}
        />
        <SelectionBar
          onTree={resting || tree ? undefined : (site, planting) => setDemo({ tree: site, planting, map: state.map })}
          controller={controller}
          map={state.map}
          selected={state.selected}
          onRotate={(steps) => dispatch({ type: 'rotateSelected', steps })}
          onStage={(steps) => dispatch({ type: 'stageSelected', steps })}
          onRemove={() => dispatch({ type: 'removeSelected' })}
          stageControls={!campWeb}
        />
      </View>

      <TopBar
        topInset={insets.top}
        canUndo={state.past.length > 0}
        canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })}
        onRedo={() => dispatch({ type: 'redo' })}
        onFit={() => controller.fit(state.map)}
        onMenu={() => setMenu(true)}
        saveState={saveState}
        controller={controller}
      />
      {(__DEV__ || campWeb) && (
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
              onPress={() => setCommand({ order })}
              style={[styles.talk, { backgroundColor: command?.order === order ? UI.gold : UI.paper }]}>
              <Text style={{ color: UI.ink, fontWeight: '700' }}>{order}</Text>
            </Pressable>
          ))}
        </View>
      )}
      <Toast message={state.message} onDismiss={dismiss} top={insets.top + 66} />
      {showRest && (
        <RestPanel
          rest={rest}
          map={state.map}
          bottomInset={insets.bottom}
          onHeight={(h, overlap) => {
            setRestHeight(Math.max(0, h - insets.bottom));
            setRestOverlap(overlap);
          }}
          onPlace={(type) => setTool(type ? { kind: 'item', type } : { kind: 'kijk' })}
        />
      )}
      {building && <ToolPanel
        tool={state.tool}
        placeRotation={state.placeRotation}
        onTool={setTool}
        onRotate={() => dispatch({ type: 'rotatePlacement' })}
        bottomInset={insets.bottom}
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
    </View>
  );
}

/** Laadt de laatst bewaarde kaart; anders het boskamp. */
function Loader() {
  const [boot, setBoot] = useState<{ map: StadMap; note: string | null } | null>(null);
  useEffect(() => {
    loadMap(saveKey)
      .catch(() => null)
      .then((res) => {
        if (res?.ok) {
          const note = res.warnings.length ? `Kaart hersteld; ${res.warnings.length} onderdelen overgeslagen.` : null;
          setBoot({ map: res.map, note });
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

export default function App() {
  return (
    <SafeAreaProvider>
      <Loader />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: PALETTE.lucht },
  stage: { position: 'absolute', left: 0, right: 0, top: 0 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  orders: { position: 'absolute', left: 12, flexDirection: 'row', gap: 8 },
  talk: { paddingHorizontal: 18, paddingVertical: 13, borderRadius: 24 },
  loading: { color: UI.inkSoft },
});
