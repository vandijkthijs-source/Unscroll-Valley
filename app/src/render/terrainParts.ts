import { Hex, hexKey, parseHexKey } from '../core/hex';
import { StadMap, def, occupancy } from '../core/map';
import { MeshData, buildCell } from './terrainGeometry';

export type TerrainPart = { key: string; cells: Hex[]; signature: string };

// Zeven bij zeven houdt het startkamp in één deel. Ook de buitenste rij
// buurtegels telt mee voor paden, oevers en randen over de deelgrens.
const size = 7;
const section = (n: number) => Math.floor((n + 3) / size);

export function terrainParts(map: StadMap) {
  const parts = new Map<string, TerrainPart>();
  const occupied = occupancy(map);
  for (const [key, cell] of map.cells) {
    const h = parseHexKey(key);
    const id = occupied.get(key);
    const item = id ? map.items.get(id) : undefined;
    // Voorraad, bouwfase en losse natuur veranderen het grondmodel niet.
    const building = item && def(item).connectors.length > 0
      ? item.type + '/' + hexKey(item.anchor) + '/' + item.rotation : '';
    const surface = cell.terrain.kind === 'water' ? 'w' : 'g' + cell.terrain.variant;
    // ook de padverbindingen: na knippen of doortrekken moet het stuk opnieuw getekend worden
    const token = key + ':' + surface + (cell.path ? 'p' + (cell.links ?? '') : '') + '/' + building + ';';
    for (let q = section(h.q - 1); q <= section(h.q + 1); q++) {
      for (let r = section(h.r - 1); r <= section(h.r + 1); r++) {
        const name = q + ',' + r;
        let part = parts.get(name);
        if (!part) {
          part = { key: name, cells: [], signature: '' };
          parts.set(name, part);
        }
        part.signature += token;
        if (q === section(h.q) && r === section(h.r)) part.cells.push(h);
      }
    }
  }
  return [...parts.values()].filter(part => part.cells.length);
}

export function buildPart(map: StadMap, part: TerrainPart) {
  const land = new MeshData(), water = new MeshData();
  for (const h of part.cells) buildCell(map, h, land, water);
  return { land, water };
}
