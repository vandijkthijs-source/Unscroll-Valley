import { missingPiles } from '../state/building';
import { UpgradePiles } from './UpgradePiles';
import { type ComponentRef, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ITEMS, ItemTypeId } from '../core/catalog';
import { Hex, hexToPoint } from '../core/hex';
import { StadMap } from '../core/map';
import { nextUnlock, opensPlans, planName, unlockedPlans } from '../core/rest';
import type { CameraController } from '../render/camera';
import { formatTime, toolCost } from '../state/energy';
import type { Tool } from '../state/sandbox';
import { ITEM_ICONS } from './icons';

const pine = '#234d40';
const glass = {
  backgroundColor: 'rgba(255,251,236,0.69)',
  backdropFilter: 'blur(18px) saturate(140%)',
  WebkitBackdropFilter: 'blur(18px) saturate(140%)',
  borderColor: 'rgba(255,255,255,0.85)', borderWidth: 1,
  boxShadow: '0 7px 26px rgba(27,48,31,0.19), inset 0 1px 0 rgba(255,255,255,0.65)',
};
const faded = { opacity: .68, filter: 'grayscale(90%)' };
export type Discovery = { at: Hex; types: ItemTypeId[] };

function Mini({ type, locked = false }: { type: ItemTypeId; locked?: boolean }) {
  return <View style={s.orb}>
    <Image source={ITEM_ICONS[type]} resizeMode="contain" style={[s.mini, locked && faded]} />
  </View>;
}

function Model({ type, fresh }: { type: ItemTypeId; fresh: boolean }) {
  const [scale] = useState(() => new Animated.Value(fresh ? .55 : 1));
  useEffect(() => {
    if (!fresh) { scale.setValue(1); return; }
    scale.setValue(.55);
    const spring = Animated.spring(scale, { toValue: 1, tension: 125, friction: 6, useNativeDriver: false });
    spring.start();
    return () => spring.stop();
  }, [scale, fresh]);
  return <Animated.View style={{ transform: [{ scale }] }}>
    <Image source={ITEM_ICONS[type]} resizeMode="contain" style={[s.model, type === 'sprokkelhut' && { height: 45 }]} />
  </Animated.View>;
}

export function Discoveries({ event, camera }: { event: Discovery; camera: CameraController }) {
  const { u, v } = hexToPoint(event.at);
  const position = useSyncExternalStore(fn => camera.onChange(fn), () => {
    const p = camera.project(u, v, .46);
    return Math.round(p.x) + ',' + Math.round(p.y);
  });
  const [x, y] = position.split(',').map(Number);
  const [t] = useState(() => new Animated.Value(0));
  useEffect(() => {
    t.setValue(0);
    const anim = Animated.timing(t, { toValue: 1, duration: 2400, useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [event, t]);
  return <Animated.View pointerEvents="none" style={[s.discovered, {
    left: Math.max(6, Math.min(camera.width - 146, x - 70)), top: Math.max(86, y - 46),
    opacity: t.interpolate({ inputRange: [0,.08,.78,1], outputRange: [0,1,1,0] }),
    transform: [{ translateY: t.interpolate({ inputRange: [0,.18,1], outputRange: [14,-9,-28] }) },
      { scale: t.interpolate({ inputRange: [0,.13,.24,1], outputRange: [.7,1.06,1,1] }) }],
  }]}>
    <Text style={s.new}>Nieuw</Text>
    {event.types.map(type => <Mini type={type} key={type} />)}
  </Animated.View>;
}

type Props = {
  map?: StadMap; tool: Tool; onTool: (tool: Tool) => void; onRotate: () => void; onDone?: () => void;
  bottomInset: number; totalMinutes?: number; energy?: number; discovery?: Discovery;
  onHeight?: (height: number) => void;
};

export function BuildDock({ map, tool, onTool, onRotate, onDone, bottomInset, totalMinutes = 0, energy = 0, discovery, onHeight }: Props) {
  const [tab, setTab] = useState<'gebouw' | 'natuur'>('gebouw');
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const plans = unlockedPlans(totalMinutes, map).filter(p =>
    (p.type === 'graanakker' || ITEMS[p.type].category !== 'natuur') === (tab === 'gebouw'));
  const selected = tool.kind === 'item' ? tool.type : undefined;
  const source = selected ?? plans.find(p => opensPlans(p.type, map).length)?.type;
  const future = source ? opensPlans(source, map) : [];
  const next = nextUnlock(totalMinutes, tab);
  const last = Math.max(0, ...plans.map(p => p.unlockAt));
  const rotating = !!selected || tool.kind === 'verplaats';
  const [appear] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const anim = Animated.spring(appear, { toValue: 1, friction: 10, tension: 115, useNativeDriver: false });
    anim.start();
    return () => anim.stop();
  }, [appear]);
  const index = discovery && tab === 'gebouw' ? plans.findIndex(p => discovery.types.includes(p.type)) : -1;
  useEffect(() => {
    if (index < 0) return;
    const id = requestAnimationFrame(() => scroller.current?.scrollTo({ x: Math.max(0, index - 1) * 102, animated: true }));
    return () => cancelAnimationFrame(id);
  }, [index]);
  return <View style={[s.frame, { paddingBottom: bottomInset + 10 }]} pointerEvents="box-none"
    onLayout={e => onHeight?.(e.nativeEvent.layout.height)}>
    <Animated.View style={[s.dock, { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0,1], outputRange: [16,0] }) }] }]}>
      <View style={s.header}>
        <View style={s.tabs}>
          {(['gebouw','natuur'] as const).map(key => <Pressable key={key} accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }} onPress={() => {
              if (key !== tab) { onTool({ kind: 'kijk' }); setTab(key); }
            }} style={[s.tab, key === tab && s.chosen]}>
            <Text style={[s.label, key === tab && s.white]}>{key === 'gebouw' ? 'Gebouwen' : 'Natuur'}</Text>
          </Pressable>)}
        </View>
        <Text style={s.balance} numberOfLines={1}>⏳ {formatTime(energy)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Klaar" onPress={onDone} hitSlop={5} style={s.close}>
          <Text style={s.cross}>×</Text>
        </Pressable>
      </View>
      <ScrollView ref={scroller} key={tab} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.list}>
        {plans.map(({ type }) => {
          const active = selected === type;
          const cost = toolCost({ kind: 'item', type });
          const fresh = discovery?.types.includes(type);
          return <Pressable key={type} accessibilityRole="button" accessibilityLabel={ITEMS[type].name}
            accessibilityState={{ selected: active }} onPress={() => onTool(active ? { kind: 'kijk' } : { kind: 'item', type })}
            style={({ pressed }) => [s.tile, active && s.active, fresh && s.fresh, pressed && { opacity: .76 }]}>
            <Model type={type} fresh={!!fresh} />
            <Text numberOfLines={1} style={s.name}>{planName(type)}</Text>
            <View style={s.price}>
              <Text style={[s.cost, cost > energy && s.short]}>{formatTime(cost)}</Text>
              {type === 'sprokkelhut' && <UpgradePiles missing={missingPiles(map, type)} />}
            </View>
            {fresh ? <Text style={s.spark}>✦</Text> : opensPlans(type, map).length > 0 && <Text style={s.link}>↗</Text>}
          </Pressable>;
        })}
      </ScrollView>
      <View style={s.foot}>
        {source && future.length ? <View style={s.chain} accessibilityLabel={planName(source) + ' opent ' + future.map(planName).join(' en ')}>
          <Mini type={source} />
          <View style={s.line} /><Text style={s.arrow}>›</Text>
          {future.map(type => <View style={s.child} key={type}>
            <Mini type={type} locked />
          </View>)}
        </View> : rotating ? <Text style={s.instruction}>{selected === 'vistent' ? 'Op gras naast water' : 'Tik op de kaart om te plaatsen'}</Text>
        : next ? <View style={s.chain}>
          <Mini type={next.type} locked />
          <Text style={s.caption}>{planName(next.type)}</Text>
          <View style={s.progress}><View style={[s.fill, { width: `${100 * (totalMinutes - last) / (next.unlockAt - last)}%` }]} /></View>
          <Text style={s.caption}>Nog {formatTime(Math.ceil(next.unlockAt - totalMinutes))}</Text>
        </View> : <Text style={s.instruction}>Alles vrijgespeeld ✓</Text>}
        {rotating && <Pressable accessibilityRole="button" accessibilityLabel="Voorvertoning draaien" onPress={onRotate} style={s.close}>
          <Text style={s.cross}>↻</Text>
        </Pressable>}
      </View>
    </Animated.View>
  </View>;
}

const s = StyleSheet.create({
  frame: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center', paddingHorizontal: 9 },
  dock: { ...glass, width: '100%', maxWidth: 540, borderRadius: 26, paddingVertical: 9, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, gap: 8 },
  tabs: { flexDirection: 'row', backgroundColor: 'rgba(255,255,255,.44)', borderRadius: 20, padding: 3 },
  tab: { paddingHorizontal: 12, justifyContent: 'center', height: 30, borderRadius: 16 },
  chosen: { backgroundColor: pine },
  label: { color: pine, fontWeight: '700', fontSize: 12 },
  white: { color: '#fffcef' },
  balance: { flex: 1, textAlign: 'right', color: pine, fontWeight: '800', fontSize: 13 },
  close: { backgroundColor: 'rgba(255,255,255,.62)', height: 32, width: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  cross: { color: pine, fontWeight: '600', fontSize: 21, lineHeight: 24 },
  list: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8, gap: 7 },
  tile: { width: 95, flexGrow: 1, maxWidth: 166, height: 98, borderRadius: 17, backgroundColor: 'rgba(255,255,255,.42)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,.62)', alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: '#f5ffe2', borderColor: '#467555', borderWidth: 2 },
  fresh: { backgroundColor: '#fff3bd', borderColor: '#e9b64d' },
  model: { width: 68, height: 59 },
  name: { color: '#22372c', fontSize: 11.5, fontWeight: '700' },
  price: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  cost: { fontSize: 11, fontWeight: '800', color: '#376242', marginTop: 1 },
  short: { color: '#994630' },
  link: { position: 'absolute', right: 7, top: 4, color: pine, fontSize: 15 },
  spark: { position: 'absolute', top: 4, right: 7, color: '#b57812', fontSize: 18 },
  foot: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, minHeight: 32, gap: 4 },
  chain: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  child: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  orb: { borderRadius: 16, width: 30, height: 30, backgroundColor: 'rgba(255,255,255,.65)', alignItems: 'center', justifyContent: 'center' },
  mini: { width: 25, height: 25 },
  line: { width: 17, height: 1.5, backgroundColor: '#60816a' },
  arrow: { marginLeft: -8, marginTop: -2, fontSize: 18, color: '#486752' },
  caption: { color: '#29483c', fontWeight: '700', fontSize: 11, flexShrink: 1 },
  instruction: { flex: 1, fontSize: 12, fontWeight: '600', color: pine, textAlign: 'center' },
  progress: { flex: 1, marginHorizontal: 5, maxWidth: 160, backgroundColor: 'rgba(35,77,64,.18)', height: 5, borderRadius: 4 },
  fill: { backgroundColor: '#52815e', height: 5, borderRadius: 4 },
  discovered: { ...glass, position: 'absolute', width: 140, paddingVertical: 5, flexDirection: 'row', gap: 5, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  new: { color: pine, fontWeight: '800', fontSize: 12 },
});
