/** Startkaarten voor het boskamp, de Molenwaard en een leeg veld. */
import { ITEMS, ItemTypeId } from './catalog';
import { Hex, hex, hexKey, hexesInRadius, neighbors, parseHexKey } from './hex';
import { StadMap, WATER, emptyMap, footprintOf, grass, placeItem, placePath, removeItem, setTerrain } from './map';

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

/** Straal van het boskamp: het handgemaakte hart (straal 5) ligt midden in een drie keer zo breed bos. */
export const CAMP_RADIUS = 15;
const CORE = 5;

// Vaste pseudo-willekeur per tegel, zodat het bos elke keer hetzelfde opbouwt.
function noise(q: number, r: number, salt: number): number {
  const x = Math.sin(q * 127.1 + r * 311.7 + salt * 74.7) * 43758.5453;
  return x - Math.floor(x);
}

// De rivier loopt door het hart over q = -1 (r ≤ 1) en q = -2 (r ≥ 2), en kronkelt daarbuiten verder.
function riverQ(r: number): number {
  const base = r <= 1 ? -1 : -2;
  const out = Math.max(0, Math.abs(r) - CORE - 1);
  return base + Math.round(Math.sin(out / 4) * Math.min(3, out / 3));
}

const outerTrees: ItemTypeId[] = ['zomereik', 'linde', 'els', 'jonge_eik', 'jonge_linde', 'struweel_els'];

function outerForest(map: StadMap): StadMap {
  const dist = (h: Hex) => Math.max(Math.abs(h.q), Math.abs(h.r), Math.abs(h.q + h.r));
  const outer = (h: Hex) => dist(h) > CORE && dist(h) <= CAMP_RADIUS;
  const water = new Set<string>();
  for (let r = -CAMP_RADIUS; r <= CAMP_RADIUS; r++) {
    const q = riverQ(r);
    const next = riverQ(r + 1);
    const cells = [hex(q, r)];
    // een stap naar q + 1 is geen buur: vul de hoek zodat de rivier aaneengesloten blijft
    if (next === q + 1) cells.push(hex(q + 1, r));
    for (const h of cells) if (outer(h)) water.add(`${h.q},${h.r}`);
  }
  for (const h of hexesInRadius(hex(0, 0), CAMP_RADIUS)) {
    if (!outer(h)) continue;
    if (water.has(`${h.q},${h.r}`)) {
      map = must(setTerrain(map, h, WATER), 'rivier');
      continue;
    }
    // bos met open plekken: dichter naar de rand toe
    const clearing = noise(Math.floor(h.q / 4), Math.floor(h.r / 4), 3) < 0.25;
    const density = clearing ? 0.06 : 0.3 + 0.15 * (dist(h) / CAMP_RADIUS);
    const roll = noise(h.q, h.r, 1);
    let type: ItemTypeId | null = null;
    if (roll < density) type = outerTrees[Math.floor(noise(h.q, h.r, 2) * outerTrees.length)];
    else if (roll < density + 0.03) type = 'veldbloemen';
    else if (roll < density + 0.04) type = 'zwerfkeien';
    if (!type) continue;
    const res = placeItem(map, type, h, Math.floor(noise(h.q, h.r, 4) * 6));
    if (res.ok && res.map) map = res.map;
  }
  return map;
}

/** Geen bomen, struiken of keien aan de waterkant: daar moeten bruggen kunnen landen. */
export function clearShores(map: StadMap): StadMap {
  const isWaterAt = (h: Hex) => map.cells.get(hexKey(h))?.terrain.kind === 'water';
  let out = map;
  for (const item of map.items.values()) {
    if (ITEMS[item.type].category !== 'natuur') continue;
    // ook grote bomen: elke tegel van de voetafdruk telt
    if (!footprintOf(item).some((h) => neighbors(h).some(isWaterAt))) continue;
    const res = removeItem(out, item.id);
    if (res.ok && res.map) out = res.map;
  }
  return out;
}

export function forestCamp(): StadMap {
  let map = grassField(CAMP_RADIUS);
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
  return clearShores(outerForest(map));
}

/**
 * Vult een bewaarde boskampkaart aan tot de volle grootte: tegels die nog ontbreken
 * krijgen het bos van een nieuw boskamp. Wat er al ligt, blijft precies zo.
 */
export function growCamp(saved: StadMap): StadMap {
  const full = forestCamp();
  let map = saved;
  for (const [key, cell] of full.cells) {
    if (map.cells.has(key)) continue;
    const res = setTerrain(map, parseHexKey(key), cell.terrain);
    if (res.ok && res.map) map = res.map;
  }
  for (const item of full.items.values()) {
    if (saved.cells.has(hexKey(item.anchor))) continue;
    const res = placeItem(map, item.type, item.anchor, item.rotation);
    if (res.ok && res.map) map = res.map;
  }
  // oudere kaarten hadden nog begroeiing aan de oever: weg, zodat er bruggen kunnen landen
  return clearShores(map);
}
