/** Startkaarten voor het boskamp, de Molenwaard en een leeg veld. */
import { ItemTypeId } from './catalog';
import { Hex, hex, hexesInRadius } from './hex';
import { StadMap, WATER, emptyMap, grass, placeItem, placePath, setTerrain } from './map';

function must(res: { ok: boolean; map?: StadMap; reason?: string }, what: string): StadMap {
  if (!res.ok || !res.map) throw new Error(`Startkaart: ${what} mislukt: ${res.reason}`);
  return res.map;
}

export function grassField(radius = 4): StadMap {
  let map = emptyMap();
  for (const h of hexesInRadius(hex(0, 0), radius)) map = must(setTerrain(map, h, grass(h)), 'gras');
  return map;
}

export function starterVillage(): StadMap {
  let map = grassField(4);
  // rivier van links naar rechts over het scherm (langs de r-as)
  for (let r = -4; r <= 4; r++) map = must(setTerrain(map, hex(0, r), WATER), 'water');

  const paths: Hex[] = [
    hex(-1, 0), hex(-1, -1), hex(-2, -1), // van de brug naar het huis
    hex(-1, 1), hex(-1, 2), // naar de molen
    hex(1, 0), hex(2, -1), hex(2, -2), // naar de bakkerij
  ];
  for (const h of paths) map = must(placePath(map, h), `pad ${h.q},${h.r}`);

  const items: [ItemTypeId, Hex, number][] = [
    ['brug', hex(0, 0), 0],
    ['huis_trapgevel', hex(-3, -1), 0],
    ['molen', hex(-2, 2), 0],
    ['graanakker', hex(-1, 3), 0],
    ['bakkerij', hex(1, -2), 0],
    ['zomereik', hex(-4, 1), 0],
    ['linde', hex(-3, 3), 1],
    ['els', hex(-4, 4), 2],
    ['struweel_els', hex(-3, 0), 0],
    ['veldbloemen', hex(-2, -2), 0],
    ['jonge_eik', hex(2, 2), 3],
    ['els', hex(1, 3), 4],
    ['zwerfkeien', hex(2, 1), 2],
    ['jonge_linde', hex(3, -4), 4],
  ];
  for (const [type, at, rot] of items) map = must(placeItem(map, type, at, rot), type);
  return map;
}

// Van achter naar voren (q = -5 … 5). Een open zichtlijn vanaf de voorste oever.
const forestRows = [
  'ELe.EL',
  'LeEL.Ea',
  'aE.LAeEL',
  'EalEL~~~~',
  '~~~~~~b.lA',
  'ELa.bF.abLE',
  'Ae.b...laE',
  'El.ab.kEL',
  'LAe...aE',
  'eEL.lEA',
  'LaEELa',
];
const vegetation: Record<string, ItemTypeId> = {
  E: 'zomereik', L: 'linde', A: 'els', e: 'jonge_eik', l: 'jonge_linde',
  a: 'struweel_els', b: 'veldbloemen', k: 'zwerfkeien', F: 'kampvuur',
};

export function forestCamp(): StadMap {
  let map = grassField(5);
  forestRows.forEach((row, i) => {
    const q = i - 5;
    [...row].forEach((symbol, j) => {
      const h = hex(q, Math.max(-5, -5 - q) + j);
      if (symbol === '.') return;
      if (symbol === '~') {
        map = must(setTerrain(map, h, WATER), 'rivier');
        return;
      }
      const rotation = symbol === 'F' ? 0 : (i * 5 + j * 2) % 6;
      map = must(placeItem(map, vegetation[symbol], h, rotation), symbol);
    });
  });
  return map;
}
