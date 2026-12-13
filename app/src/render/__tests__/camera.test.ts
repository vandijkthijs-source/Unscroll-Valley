import { hex, hexToPoint } from '../../core/hex';
import { forestCamp, grassField } from '../../core/starter';
import { CameraController, DEFAULT_PITCH, MAX_PITCH, MIN_PITCH } from '../camera';

function cam() {
  const c = new CameraController();
  c.setSize(400, 800);
  return c;
}

describe('camera', () => {
  it('opent met het kampvuur centraal en kan uitzoomen naar het overzicht', () => {
    const c = cam();
    const map = forestCamp();
    c.openMap(map);
    expect(c.project(0, 0).x).toBeCloseTo(200);
    expect(c.project(0, 0).y).toBeCloseTo(400);
    const opening = c.zoom;
    c.fit(map);
    expect(c.zoom).toBeLessThan(opening);
  });

  it('pick en project zijn elkaars omgekeerde, ook gedraaid en gekanteld', () => {
    const c = cam();
    for (const [yaw, pitch] of [[0, DEFAULT_PITCH], [1.1, 0.5], [-2.4, 1.3], [3.1, MIN_PITCH]]) {
      c.yaw = yaw;
      c.pitch = pitch;
      c.update();
      for (const p of [{ u: 0, v: 0 }, { u: 1.5, v: -2 }]) {
        const s = c.project(p.u, p.v);
        const back = c.pick(s.x, s.y)!;
        expect(back.u).toBeCloseTo(p.u, 4);
        expect(back.v).toBeCloseTo(p.v, 4);
      }
    }
  });

  it('draaien en kantelen houden het punt onder je vingers op zijn plek', () => {
    const c = cam();
    const x = 120;
    const y = 300;
    const before = c.pick(x, y)!;
    c.rotateAt(x, y, 0.7);
    c.tiltAt(x, y, 0.3);
    const after = c.pick(x, y)!;
    expect(after.u).toBeCloseTo(before.u, 4);
    expect(after.v).toBeCloseTo(before.v, 4);
  });

  it('kantelen blijft binnen de grenzen', () => {
    const c = cam();
    c.tiltAt(200, 400, 10);
    expect(c.pitch).toBeCloseTo(MAX_PITCH);
    c.tiltAt(200, 400, -10);
    expect(c.pitch).toBeCloseTo(MIN_PITCH);
  });

  it('terugzetten geeft het standaardzicht', () => {
    const c = cam();
    c.rotateAt(10, 10, 2);
    c.tiltAt(10, 10, 0.4);
    c.resetView();
    expect(c.yaw).toBe(0);
    expect(c.pitch).toBeCloseTo(DEFAULT_PITCH);
  });

  it('hele kaart in beeld, in elke stand', () => {
    const c = cam();
    const map = grassField(4);
    for (const yaw of [0, 0.8, 2.2, -1.5]) {
      c.yaw = yaw;
      c.pitch = yaw === 0 ? DEFAULT_PITCH : 1.0;
      c.fit(map);
      for (const h of [hex(4, 0), hex(-4, 0), hex(0, 4), hex(0, -4), hex(4, -4), hex(-4, 4)]) {
        const p = hexToPoint(h);
        const s = c.project(p.u, p.v);
        expect(s.x).toBeGreaterThan(0);
        expect(s.x).toBeLessThan(c.width);
        expect(s.y).toBeGreaterThan(0);
        expect(s.y).toBeLessThan(c.height);
      }
    }
  });
});
