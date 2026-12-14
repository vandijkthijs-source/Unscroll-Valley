import * as THREE from 'three';

type Mood = 'verdrietig' | 'koud' | 'blij' | 'lief' | 'verbaasd' | 'boos' | 'muziek';
const exchange: Mood[] = ['blij', 'lief', 'lief', 'blij', 'muziek', 'verbaasd', 'boos', 'verbaasd', 'lief', 'muziek'];
const ink = 0x51332d;
const paper = 0xfff9e9;

// Kleine eigen pictogrammen. Geen webcanvas of toestelafhankelijke emoji.
function pixel(mood: Mood, x: number, y: number) {
  const ellipse = (w: number, h: number) => (x / w) ** 2 + (y / h) ** 2 < 1;
  const dot = (cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 < r * r;
  const line = (ax: number, ay: number, bx: number, by: number, r: number) => {
    const dx = bx - ax, dy = by - ay;
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    return dot(ax + dx * t, ay + dy * t, r);
  };
  if (!ellipse(46, 34)) {
    if (y < -43 || y > -25 || Math.abs(x) > (y + 44) * 0.9) return null;
    return Math.abs(x) < (y + 39) * 0.9 ? paper : ink;
  }
  if (!ellipse(43, 31) && !(y < -28 && Math.abs(x) < 8)) return ink;
  const a = Math.abs(x);
  if (mood === 'lief') {
    if (dot(-10, 7, 13) || dot(10, 7, 13) || (y <= 3 && a < (y + 22) * 0.93)) {
      return dot(-13, 12, 3) ? 0xffb6ac : 0xe34355;
    }
  } else if (mood === 'muziek') {
    if (dot(-15, -12, 8) || dot(10, -7, 8) || line(-10, -11, -10, 14, 3) ||
        line(15, -7, 15, 19, 3) || line(-10, 13, 15, 18, 4)) return 0x247578;
  } else if (dot(0, 0, 24)) {
    if (dot(0, 0, 22)) {
      if (mood === 'verdrietig' || mood === 'koud') {
        if (line(-15, 8, -6, 12, 1.65) || line(6, 12, 15, 8, 1.65) ||
            dot(-10, 4, 2.8) || dot(10, 4, 2.8) ||
            (a <= 8 && Math.abs(y + 8 + x * x * .065) < 1.9)) return ink;
        if (dot(13, -5, 3.8) || line(11, 0, 13, -5, 1.9)) return 0x1979ce;
        return mood === 'koud' ? 0x9de5ff : 0xffcb43;
      }
      if (dot(-9, 5, 3.1) || dot(9, 5, 3.1)) return ink;
      if (mood === 'boos') {
        if (line(-15, 14, -4, 8, 2.4) || line(4, 8, 15, 14, 2.4) ||
            (a < 10 && Math.abs(y + 6 + a * a * 0.06) < 2.5)) return ink;
        return 0xf4794f;
      }
      if (mood === 'verbaasd' ? dot(0, -9, 5.7) : a < 12 && Math.abs(y + 12 - a * a * 0.056) < 2.6) return ink;
      return 0xffcb43;
    }
    return ink;
  }
  return paper;
}

const materials = new Map<Mood, THREE.SpriteMaterial>();
function material(mood: Mood) {
  const cached = materials.get(mood);
  if (cached) return cached;
  const pixels = new Uint8Array(96 * 80 * 4);
  for (let j = 0; j < 80; j++) for (let i = 0; i < 96; i++) {
    const rgb = pixel(mood, i - 47.5, j - 43.5);
    if (rgb !== null) pixels.set([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255], (j * 96 + i) * 4);
  }
  const map = new THREE.DataTexture(pixels, 96, 80);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mat = new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false });
  materials.set(mood, mat);
  return mat;
}

export function speechBubble(model: THREE.Object3D) {
  const sprite = new THREE.Sprite(material('blij'));
  sprite.center.set(0.5, 0);
  sprite.visible = false;
  model.add(sprite);
  return (time: number, second: boolean, zoom: number, seated: boolean, offset = 0, mood?: Mood) => {
    const turn = Math.floor(time / 3.2);
    const t = time - turn * 3.2;
    sprite.visible = time >= 0 && ((mood && mood !== 'lief') || (turn % 2 === 1) === second) && t > 0.16 && t < 2.72;
    if (!sprite.visible) return;
    sprite.material = material(mood ?? exchange[(turn + offset) % exchange.length]);
    const pop = THREE.MathUtils.smoothstep(t, 0.16, 0.42) * (1 - THREE.MathUtils.smoothstep(t, 2.45, 2.72));
    const width = THREE.MathUtils.clamp(zoom * 0.235, 21, 36) * pop / zoom;
    sprite.scale.set(width, width * 80 / 96, 1);
    sprite.position.set(0, (seated ? 0.325 : 0.39) + 0.009 * Math.sin(t * 4), 0);
  };
}
