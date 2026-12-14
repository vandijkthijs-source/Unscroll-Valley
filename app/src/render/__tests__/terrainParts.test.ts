import { hex } from '../../core/hex';
import { placePath } from '../../core/map';
import { grassField } from '../../core/starter';
import { cut } from '../../core/paths';
import { terrainParts } from '../terrainParts';

describe('verbindingen tekenen opnieuw', () => {
  it('na knippen verandert de handtekening van het stuk', () => {
    let m = grassField(3);
    for (const h of [hex(0, 0), hex(1, 0)]) {
      const r = placePath(m, h);
      if (!r.ok) throw new Error();
      m = r.map;
    }
    const before = terrainParts(m).map((p) => p.signature).join();
    const after = terrainParts(cut(m, hex(0, 0), hex(1, 0))).map((p) => p.signature).join();
    expect(after).not.toBe(before);
  });
});
