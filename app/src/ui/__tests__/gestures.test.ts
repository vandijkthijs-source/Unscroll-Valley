import { isTiltGesture } from '../TouchLayer';

const two = (a: [number, number], b: [number, number]) => ({
  a: { x: a[0], y: a[1] },
  b: { x: b[0], y: b[1] },
  dist: Math.hypot(a[0] - b[0], a[1] - b[1]),
  angle: Math.atan2(b[1] - a[1], b[0] - a[0]),
  mid: { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 },
});

describe('twee vingers', () => {
  const start = two([100, 400], [250, 400]);
  it('samen omhoog of omlaag schuiven is kantelen', () => {
    expect(isTiltGesture(start, two([102, 370], [249, 368]))).toBe(true);
    expect(isTiltGesture(start, two([100, 430], [251, 432]))).toBe(true);
  });
  it('knijpen, twisten en zijwaarts schuiven zijn geen kantelen', () => {
    expect(isTiltGesture(start, two([80, 400], [270, 400]))).toBe(false);
    expect(isTiltGesture(start, two([100, 420], [250, 380]))).toBe(false);
    expect(isTiltGesture(start, two([130, 402], [280, 401]))).toBe(false);
  });
});
