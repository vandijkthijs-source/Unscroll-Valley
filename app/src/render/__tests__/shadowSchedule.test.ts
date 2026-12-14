import { shadowSchedule, type Detail } from '../treeDetail';

for (const [level, rate] of [['near', 20], ['middle', 12], ['far', 8]] as const) {
  test(`schaduwen ${level} blijven bewegen bij stilstand en schuiven`, () => {
    for (const speed of [0, .01]) {
      const refresh = shadowSchedule();
      expect(refresh(0, level, 0, 0, 10)).toBe(true);
      let updates = 0;
      for (let i = 1; i <= 600; i++) {
        if (refresh(1 / 60, level, i * speed, 0, 10)) updates++;
      }
      expect(updates).toBe(rate * 10);
    }
  });
}

test('direct nieuwe schaduwen na verplaatsen, zoomen of wisselen van detailniveau', () => {
  const refresh = shadowSchedule();
  const levels: Detail[] = ['near', 'middle', 'far'];
  for (const level of levels) {
    expect(refresh(0, level, 0, 0, 10)).toBe(true);
    expect(refresh(0, level, 0, 0, 10)).toBe(false);
  }
  expect(refresh(0, 'far', 0, 5, 10)).toBe(true);
  expect(refresh(0, 'far', 0, 5, 14)).toBe(true);
});
