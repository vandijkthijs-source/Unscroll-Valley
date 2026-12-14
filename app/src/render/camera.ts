import * as THREE from 'three';

import { Point, hexToPoint, parseHexKey } from '../core/hex';
import { StadMap } from '../core/map';

/**
 * Kijkrichting van de Diorama-camera in Blender (4.9, -4.9, 4.32), na de
 * 45-gradendraaiing naar app-assen: (u = 6.93, v = 0, hoogte = 4.32).
 */
export const VIEW_DIR = new THREE.Vector3(6.93, 4.32, 0).normalize();

export const MIN_ZOOM = 22;
export const MAX_ZOOM = 420;
/** Het openingsbeeld blijft hieronder, zodat je vanaf de start nog kunt inzoomen. */
const OPEN_ZOOM = 260;

/** Standaard kanteling: die van de Diorama-camera (±32°). */
export const DEFAULT_PITCH = Math.atan2(4.32, 6.93);
/** Niet platter dan 18°, niet steiler dan bijna recht van boven. */
export const MIN_PITCH = (18 * Math.PI) / 180;
export const MAX_PITCH = (84 * Math.PI) / 180;

/** Kijkrichting (van doel naar camera) bij een draaiing en kanteling. */
export function viewDirection(yaw: number, pitch: number): THREE.Vector3 {
  const c = Math.cos(pitch);
  return new THREE.Vector3(c * Math.cos(yaw), Math.sin(pitch), -c * Math.sin(yaw));
}

const GROUND = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

/** Orthografische camera die je kunt schuiven, zoomen, draaien en kantelen. */
export class CameraController {
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  target: Point = { u: 0, v: 0 };
  /** Pixels per wereldeenheid (één hex is 1 breed). */
  zoom = 70;
  /** Draaiing rond de verticale as (radialen); 0 = de Blender-diorama. */
  yaw = 0;
  /** Kanteling boven het maaiveld (radialen). */
  pitch = DEFAULT_PITCH;
  width = 1;
  height = 1;
  private readonly raycaster = new THREE.Raycaster();
  private readonly listeners = new Set<() => void>();

  constructor() {
    this.update();
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  setSize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    if (width === this.width && height === this.height) return;
    this.width = width;
    this.height = height;
    this.update();
  }

  update() {
    const cam = this.camera;
    const t = new THREE.Vector3(this.target.u, 0, -this.target.v);
    cam.position.copy(t).addScaledVector(viewDirection(this.yaw, this.pitch), 60);
    cam.up.set(0, 1, 0);
    cam.lookAt(t);
    cam.left = -this.width / 2;
    cam.right = this.width / 2;
    cam.top = this.height / 2;
    cam.bottom = -this.height / 2;
    cam.zoom = this.zoom;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.listeners.forEach((fn) => fn());
  }

  /** Schermpunt (pixels binnen het canvas) naar een punt op het maaiveld. */
  pick(x: number, y: number): Point | null {
    const ndc = new THREE.Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(GROUND, hit)) return null;
    return { u: hit.x, v: -hit.z };
  }

  /** Schuif zo dat het punt onder (x0, y0) naar (x1, y1) meeschuift. */
  panBy(x0: number, y0: number, x1: number, y1: number) {
    const a = this.pick(x0, y0);
    const b = this.pick(x1, y1);
    if (!a || !b) return;
    this.target = { u: this.target.u + a.u - b.u, v: this.target.v + a.v - b.v };
    this.update();
  }

  /** Zoom rond een schermpunt: wat onder je vingers ligt, blijft daar liggen. */
  zoomAt(x: number, y: number, factor: number) {
    const before = this.pick(x, y);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    this.update();
    const after = this.pick(x, y);
    if (before && after) {
      this.target = { u: this.target.u + before.u - after.u, v: this.target.v + before.v - after.v };
      this.update();
    }
  }

  /** Draai het zicht rond het schermpunt (x, y): wat daar ligt, blijft liggen. */
  rotateAt(x: number, y: number, radians: number) {
    const before = this.pick(x, y);
    this.yaw = normalizeAngle(this.yaw + radians);
    this.update();
    this.keep(before, x, y);
  }

  /** Kantel het zicht rond het schermpunt (x, y), binnen de grenzen. */
  tiltAt(x: number, y: number, radians: number) {
    const before = this.pick(x, y);
    this.pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, this.pitch + radians));
    this.update();
    this.keep(before, x, y);
  }

  /** Terug naar de standaard draaiing en kanteling, rond het midden van het beeld. */
  resetView() {
    this.yaw = 0;
    this.pitch = DEFAULT_PITCH;
    this.update();
  }

  /** Wereldpunt (u, v, hoogte) naar schermpixels binnen het canvas. */
  project(u: number, v: number, h = 0): { x: number; y: number } {
    const p = new THREE.Vector3(u, h, -v).project(this.camera);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height };
  }

  private keep(before: Point | null, x: number, y: number) {
    const after = this.pick(x, y);
    if (before && after) {
      this.target = { u: this.target.u + before.u - after.u, v: this.target.v + before.v - after.v };
      this.update();
    }
  }

  /** Open het boskamp dichtbij. De overzichtsknop blijft de hele kaart tonen. */
  openMap(map: StadMap) {
    const camp = [...map.items.values()].find(item => item.type === 'kampvuur');
    if (!camp || [...map.items.values()].some(item =>
      ['huis_trapgevel', 'bakkerij', 'molen', 'brug'].includes(item.type))) {
      this.fit(map);
      return;
    }
    this.target = hexToPoint(camp.anchor);
    this.yaw = 0;
    this.pitch = Math.PI / 4;
    this.zoom = Math.min(OPEN_ZOOM, this.width / 2.85, this.height / 3.2);
    this.update();
  }

  /** Zet de hele kaart in beeld, bij de huidige draaiing en kanteling. */
  fit(map: StadMap) {
    if (map.cells.size === 0) {
      this.target = { u: 0, v: 0 };
      this.zoom = 70;
      this.update();
      return;
    }
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const key of map.cells.keys()) {
      const p = hexToPoint(parseHexKey(key));
      minU = Math.min(minU, p.u);
      maxU = Math.max(maxU, p.u);
      minV = Math.min(minV, p.v);
      maxV = Math.max(maxV, p.v);
    }
    this.target = { u: (minU + maxU) / 2, v: (minV + maxV) / 2 };
    this.update();
    // meet de kaart in camera-assen (orthografisch: los van de zoom), met ruimte voor gebouwen
    const view = this.camera.matrixWorldInverse;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const key of map.cells.keys()) {
      const p = hexToPoint(parseHexKey(key));
      for (const h of [0, 0.9]) {
        for (const [du, dv] of [[-0.6, -0.6], [0.6, 0.6], [-0.6, 0.6], [0.6, -0.6]]) {
          const c = new THREE.Vector3(p.u + du, h, -(p.v + dv)).applyMatrix4(view);
          x0 = Math.min(x0, c.x);
          x1 = Math.max(x1, c.x);
          y0 = Math.min(y0, c.y);
          y1 = Math.max(y1, c.y);
        }
      }
    }
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(this.width / (x1 - x0), this.height / (y1 - y0)) * 0.95));
    this.update();
  }
}

function normalizeAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
