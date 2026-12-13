/**
 * Kleuren uit de V2-materialen van Stadje_Molenwaard_v03.blend (sRGB).
 */
export const PALETTE = {
  weide: ['#7cae53', '#83b358', '#8bb85d', '#93bd61', '#9ac366', '#a3c769'],
  zoom0: '#779e49',
  zoom4: '#80a854',
  meer6: '#78ac50',
  meer8: '#e9c58a',
  meer9: '#376f81',
  beek0: '#369baf',
  beek1: '#42b3be',
  beek2: '#66cdcb',
  beek3: '#b9e7d7',
  laag0: '#749e42',
  laag4: '#a97650',
  laag5: '#b88660',
  oogst6: '#c89958',
  oogst7: '#e3bb7b',
  oogst8: '#f2cd91',
  erf0: '#d9b982',
  haver5: '#ac7948', // akkergrond onder het graan
  lucht: '#cfe3e8',
} as const;

export type Rgb = readonly [number, number, number];

function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

const cache = new Map<string, Rgb>();

/** Hex-kleur naar lineaire RGB (three.js verwacht vertexkleuren lineair). */
export function linear(hexColor: string): Rgb {
  let c = cache.get(hexColor);
  if (!c) {
    const n = parseInt(hexColor.slice(1), 16);
    c = [srgbToLinear(((n >> 16) & 255) / 255), srgbToLinear(((n >> 8) & 255) / 255), srgbToLinear((n & 255) / 255)];
    cache.set(hexColor, c);
  }
  return c;
}
