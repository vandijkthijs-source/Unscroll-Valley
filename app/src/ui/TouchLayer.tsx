/**
 * Aanraken en slepen boven het 3D-canvas.
 *
 *  - Rondkijken: één vinger schuift de kaart; tikken op een item selecteert het.
 *  - Gras, water, pad, gum: één vinger schildert over de hexen.
 *  - Item: één vinger sleept de voorvertoning, loslaten zet neer;
 *    een tik met een tweede vinger tijdens het slepen draait de voorvertoning.
 *  - Draaien, route: tikken; slepen schuift de kaart.
 *  - Altijd, twee vingers: schuiven, knijpen (zoomen) en twisten (zicht draaien);
 *    samen omhoog of omlaag schuiven kantelt het zicht.
 *  - Web: muiswiel zoomt; rechtermuisknop (of Alt + slepen) draait en kantelt.
 */
import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  GestureResponderEvent,
  PanResponder,
  PanResponderInstance,
  Platform,
  StyleSheet,
  View,
} from 'react-native';

import { Hex, hexKey, pointToHex } from '../core/hex';
import { CameraController } from '../render/camera';
import { Tool, isBrush, isPlacing } from '../state/sandbox';

type Callbacks = {
  tool: Tool;
  onApply: (at: Hex) => void;
  onStrokeStart: () => void;
  onStrokeEnd: () => void;
  onHover: (at: Hex | null) => void;
  onRotatePreview: () => void;
  /** Eerst gevraagd bij een tik (schermpunt); true = afgehandeld, bijvoorbeeld een bewoner aangetikt. */
  onTapPoint?: (x: number, y: number) => boolean;
};

type Mode = 'idle' | 'tap' | 'pan' | 'paint' | 'drag-item' | 'two' | 'pinch' | 'tilt' | 'orbit';
type Two = { a: Pt; b: Pt; dist: number; angle: number; mid: Pt };
type Pt = { x: number; y: number };

const TAP_SLOP = 8;
/** Zoveel pixels bewegen twee vingers voordat we beslissen: kantelen of knijpen/draaien. */
const TWO_SLOP = 12;
/** Twisten met twee vingers: het zicht draait even ver mee als je vingers. */
const TWIST_SIGN = 1;
/** Kantelen: radialen per pixel verticaal schuiven. */
const TILT_PER_PX = 0.006;
/** Muis: radialen per pixel horizontaal slepen. */
const ORBIT_PER_PX = 0.008;

function twoOf(a: Pt, b: Pt): Two {
  return {
    a,
    b,
    dist: Math.hypot(a.x - b.x, a.y - b.y),
    angle: Math.atan2(b.y - a.y, b.x - a.x),
    mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
  };
}

/** Kleinste hoekverschil, zodat een twist over ±180° niet doorslaat. */
function angleDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** Twee vingers die samen verticaal schuiven (zonder knijpen) kantelen het zicht. */
export function isTiltGesture(start: Two, now: Two): boolean {
  const da = { x: now.a.x - start.a.x, y: now.a.y - start.a.y };
  const db = { x: now.b.x - start.b.x, y: now.b.y - start.b.y };
  const vertical = (d: Pt) => Math.abs(d.y) > Math.abs(d.x) * 1.5;
  const sameWay = Math.sign(da.y) === Math.sign(db.y) && da.y !== 0;
  const noPinch = Math.abs(now.dist - start.dist) < Math.max(10, start.dist * 0.15);
  return vertical(da) && vertical(db) && sameWay && noPinch;
}

function touchesOf(e: GestureResponderEvent) {
  const t = e.nativeEvent.touches;
  return t && t.length > 0 ? t : [e.nativeEvent];
}

/** Alle veranderlijke gebarenstatus, buiten React om. */
class Gestures {
  cb: Callbacks;
  origin: Pt = { x: 0, y: 0 };
  mode: Mode = 'idle';
  private start: Pt = { x: 0, y: 0 };
  private last: Pt = { x: 0, y: 0 };
  private lastHex: string | null = null;
  private twoStart: Two | null = null;
  private twoLast: Two | null = null;
  private extraFinger = false;
  private orbitFromWeb = false;
  private orbitLast: Pt = { x: 0, y: 0 };
  readonly responder: PanResponderInstance;

  constructor(
    private readonly camera: CameraController,
    cb: Callbacks,
  ) {
    this.cb = cb;
    this.responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => this.grant(e),
      onPanResponderMove: (e) => this.move(e),
      onPanResponderRelease: () => this.release(),
      onPanResponderTerminate: () => this.terminate(),
    });
  }

  local(t: { pageX: number; pageY: number }): Pt {
    return { x: t.pageX - this.origin.x, y: t.pageY - this.origin.y };
  }

  hexAt(x: number, y: number): Hex | null {
    const p = this.camera.pick(x, y);
    return p ? pointToHex(p) : null;
  }

  /** Schilder alle hexen langs de lijn, zodat snel slepen niets overslaat. */
  private paintLine(from: Pt, to: Pt) {
    const a = this.camera.pick(from.x, from.y);
    const b = this.camera.pick(to.x, to.y);
    if (!a || !b) return;
    const steps = Math.max(1, Math.ceil(Math.hypot(b.u - a.u, b.v - a.v) / 0.2));
    for (let i = 1; i <= steps; i++) {
      const h = pointToHex({ u: a.u + ((b.u - a.u) * i) / steps, v: a.v + ((b.v - a.v) * i) / steps });
      const k = hexKey(h);
      if (k !== this.lastHex) {
        this.lastHex = k;
        this.cb.onApply(h);
        this.cb.onHover(h);
      }
    }
  }

  private twoNow(e: GestureResponderEvent): Two {
    const [t0, t1] = touchesOf(e);
    return twoOf(this.local(t0), this.local(t1));
  }

  private startTwo(e: GestureResponderEvent) {
    if (this.mode === 'paint') this.cb.onStrokeEnd();
    this.mode = 'two';
    this.twoStart = this.twoNow(e);
    this.twoLast = this.twoStart;
    this.cb.onHover(null);
  }

  /** Twee vingers: eerst kijken wat het wordt, daarna kantelen of knijpen/draaien/schuiven. */
  private moveTwo(e: GestureResponderEvent) {
    const now = this.twoNow(e);
    const start = this.twoStart!;
    const last = this.twoLast!;
    if (this.mode === 'two') {
      const moved = Math.max(Math.hypot(now.a.x - start.a.x, now.a.y - start.a.y), Math.hypot(now.b.x - start.b.x, now.b.y - start.b.y));
      if (moved < TWO_SLOP) return;
      this.mode = isTiltGesture(start, now) ? 'tilt' : 'pinch';
    }
    if (this.mode === 'tilt') {
      this.camera.tiltAt(this.camera.width / 2, this.camera.height / 2, (now.mid.y - last.mid.y) * TILT_PER_PX);
    } else {
      this.camera.panBy(last.mid.x, last.mid.y, now.mid.x, now.mid.y);
      if (last.dist > 10) this.camera.zoomAt(now.mid.x, now.mid.y, now.dist / last.dist);
      this.camera.rotateAt(now.mid.x, now.mid.y, TWIST_SIGN * angleDelta(last.angle, now.angle));
    }
    this.twoLast = now;
  }

  private grant(e: GestureResponderEvent) {
    if (this.orbitFromWeb) {
      this.mode = 'orbit';
      return;
    }
    const touches = touchesOf(e);
    if (touches.length >= 2) return this.startTwo(e);
    const p = this.local(touches[0]);
    this.start = p;
    this.last = p;
    this.lastHex = null;
    this.extraFinger = false;
    const tool = this.cb.tool;
    if (isBrush(tool)) {
      this.mode = 'paint';
      this.cb.onStrokeStart();
      const h = this.hexAt(p.x, p.y);
      if (h) {
        this.lastHex = hexKey(h);
        this.cb.onApply(h);
        this.cb.onHover(h);
      }
    } else if (isPlacing(tool) || tool.kind === 'padleg' || tool.kind === 'knip') {
      this.mode = 'drag-item';
      this.cb.onHover(this.hexAt(p.x, p.y));
    } else {
      this.mode = 'tap';
    }
  }

  private move(e: GestureResponderEvent) {
    if (this.mode === 'orbit') return;
    const touches = touchesOf(e);
    if (this.mode === 'drag-item') {
      // tweede vinger tijdens het slepen: één stap draaien, de eerste vinger blijft slepen
      if (touches.length >= 2) {
        if (!this.extraFinger) {
          this.extraFinger = true;
          this.cb.onRotatePreview();
        }
      } else {
        this.extraFinger = false;
      }
      const p = this.local(touches[0]);
      this.cb.onHover(this.hexAt(p.x, p.y));
      this.last = p;
      return;
    }
    if (touches.length >= 2) {
      if (this.mode === 'two' || this.mode === 'pinch' || this.mode === 'tilt') return this.moveTwo(e);
      return this.startTwo(e);
    }
    if (this.mode === 'two' || this.mode === 'pinch' || this.mode === 'tilt') return; // na twee vingers niet per ongeluk schilderen
    const p = this.local(touches[0]);
    if (this.mode === 'tap' && Math.hypot(p.x - this.start.x, p.y - this.start.y) > TAP_SLOP) this.mode = 'pan';
    if (this.mode === 'pan') this.camera.panBy(this.last.x, this.last.y, p.x, p.y);
    else if (this.mode === 'paint') this.paintLine(this.last, p);
    this.last = p;
  }

  private release() {
    if (this.mode === 'paint') this.cb.onStrokeEnd();
    if (this.mode === 'tap' && this.cb.onTapPoint?.(this.last.x, this.last.y)) {
      // afgehandeld (bewoner aangetikt): niets op de kaart
    } else if (this.mode === 'tap' || this.mode === 'drag-item') {
      const h = this.hexAt(this.last.x, this.last.y);
      if (h) this.cb.onApply(h);
    }
    if (Platform.OS !== 'web' && this.mode !== 'drag-item') this.cb.onHover(null);
    this.mode = 'idle';
  }

  private terminate() {
    if (this.mode === 'paint') this.cb.onStrokeEnd();
    this.mode = 'idle';
  }

  setCallbacks(cb: Callbacks) {
    this.cb = cb;
  }

  setOrigin(x: number, y: number) {
    this.origin = { x, y };
  }

  /** Web: muis-hover, scrollwiel en draaien/kantelen met de rechtermuisknop. Geeft een opruimfunctie terug. */
  attachWeb(el: HTMLElement): () => void {
    const rect = () => el.getBoundingClientRect();
    const isOrbit = (ev: PointerEvent) => ev.pointerType === 'mouse' && (ev.button === 2 || ev.button === 1 || (ev.button === 0 && ev.altKey));
    // op window in de capture-fase, zodat het vóór de React Native-responder gebeurt
    const down = (ev: PointerEvent) => {
      if (!el.contains(ev.target as Node) || !isOrbit(ev)) return;
      ev.preventDefault();
      this.orbitFromWeb = true;
      this.orbitLast = { x: ev.clientX, y: ev.clientY };
      this.cb.onHover(null);
    };
    const orbitMove = (ev: PointerEvent) => {
      if (!this.orbitFromWeb) return;
      const dx = ev.clientX - this.orbitLast.x;
      const dy = ev.clientY - this.orbitLast.y;
      this.orbitLast = { x: ev.clientX, y: ev.clientY };
      const cx = this.camera.width / 2;
      const cy = this.camera.height / 2;
      if (dx) this.camera.rotateAt(cx, cy, -dx * ORBIT_PER_PX);
      if (dy) this.camera.tiltAt(cx, cy, dy * TILT_PER_PX);
    };
    const up = () => {
      if (!this.orbitFromWeb) return;
      this.orbitFromWeb = false;
      this.mode = 'idle';
    };
    const noMenu = (ev: Event) => ev.preventDefault();
    const move = (ev: PointerEvent) => {
      if (this.orbitFromWeb) return;
      if (this.mode !== 'idle' && this.mode !== 'drag-item') return;
      const r = rect();
      this.cb.onHover(this.hexAt(ev.clientX - r.left, ev.clientY - r.top));
    };
    const leave = () => this.cb.onHover(null);
    const wheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = rect();
      const x = ev.clientX - r.left;
      const y = ev.clientY - r.top;
      if (ev.ctrlKey || Math.abs(ev.deltaY) >= Math.abs(ev.deltaX)) {
        this.camera.zoomAt(x, y, Math.exp(-ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0015)));
      } else {
        this.camera.panBy(x, y, x - ev.deltaX, y - ev.deltaY);
      }
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', orbitMove, true);
    window.addEventListener('pointerup', up, true);
    el.addEventListener('contextmenu', noMenu);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointermove', orbitMove, true);
      window.removeEventListener('pointerup', up, true);
      el.removeEventListener('contextmenu', noMenu);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('wheel', wheel);
    };
  }
}

type Props = Callbacks & { controller: CameraController };

export function TouchLayer({ controller, ...callbacks }: Props) {
  const view = useRef<ComponentRef<typeof View>>(null);
  const [gestures] = useState(() => new Gestures(controller, callbacks));

  useEffect(() => {
    gestures.setCallbacks(callbacks);
  });

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = view.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    return gestures.attachWeb(el);
  }, [gestures]);

  const measure = () => {
    view.current?.measureInWindow((x, y) => gestures.setOrigin(x, y));
  };

  return <View ref={view} style={styles.layer} onLayout={measure} {...gestures.responder.panHandlers} />;
}

const styles = StyleSheet.create({
  // op het web: de browser mag knijpen en slepen niet zelf afhandelen (pagina-zoom)
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, ...(Platform.OS === 'web' ? ({ touchAction: 'none' } as object) : {}) },
});
