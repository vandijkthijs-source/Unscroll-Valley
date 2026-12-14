import { reachable } from '../../core/reach';
import { forestCamp } from '../../core/starter';
import { isLand } from '../../core/map';

it('op de echte bos-kaart: een deel bereikbaar, de overkant van het water niet', () => {
  const m = forestCamp();
  let land = 0, ok = 0;
  for (const key of m.cells.keys()) {
    const [q, r] = key.split(',').map(Number);
    const h = { q, r };
    if (!isLand(m, h)) continue;
    land++;
    if (reachable(m, h)) ok++;
  }
  expect(ok).toBeGreaterThan(20);
  expect(ok).toBeLessThan(land);
});
