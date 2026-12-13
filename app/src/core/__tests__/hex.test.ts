import {
  DIRS,
  DIR_OFFSETS,
  dirAngle,
  dirBetween,
  hex,
  hexDistance,
  hexKey,
  hexToPoint,
  hexesInRadius,
  neighbor,
  opposite,
  parseHexKey,
  pointToHex,
  rotateDir,
  rotateHex,
} from '../hex';

describe('hexraster', () => {
  const area = hexesInRadius(hex(0, 0), 6);

  it('telt het juiste aantal hexen binnen een straal', () => {
    expect(area).toHaveLength(1 + 3 * 6 * 7);
  });

  it('buren liggen op afstand 1 en in de richting van hun rand', () => {
    for (const d of DIRS) {
      const n = hexToPoint(neighbor(hex(0, 0), d));
      expect(Math.hypot(n.u, n.v)).toBeCloseTo(1, 10);
      expect(Math.atan2(n.v, n.u)).toBeCloseTo(Math.atan2(Math.sin(dirAngle(d)), Math.cos(dirAngle(d))), 10);
      expect(hexDistance(hex(0, 0), neighbor(hex(0, 0), d))).toBe(1);
    }
  });

  it('dirBetween is de inverse van neighbor, en opposite keert om', () => {
    for (const h of area) {
      for (const d of DIRS) {
        expect(dirBetween(h, neighbor(h, d))).toBe(d);
        expect(dirBetween(neighbor(h, d), h)).toBe(opposite(d));
      }
    }
    expect(dirBetween(hex(0, 0), hex(2, 0))).toBeNull();
  });

  it('draaien van richtingen en vectoren klopt met elkaar', () => {
    for (const d of DIRS) {
      for (let k = -6; k <= 12; k++) {
        const rotated = rotateHex(DIR_OFFSETS[d], k);
        expect(rotated).toEqual(DIR_OFFSETS[rotateDir(d, k)]);
      }
    }
    for (const h of area) expect(rotateHex(h, 6)).toEqual(h);
  });

  it('punt -> hex -> punt is stabiel, ook vlak bij de rand', () => {
    for (const h of area) {
      const p = hexToPoint(h);
      expect(pointToHex(p)).toEqual(h);
      for (const d of DIRS) {
        const a = dirAngle(d);
        const near = { u: p.u + 0.49 * Math.cos(a), v: p.v + 0.49 * Math.sin(a) };
        expect(pointToHex(near)).toEqual(h);
      }
    }
  });

  it('sleutels gaan heen en terug, zonder -0', () => {
    for (const h of area) expect(parseHexKey(hexKey(h))).toEqual(h);
    expect(hexKey(hex(-0, 0))).toBe('0,0');
  });
});
