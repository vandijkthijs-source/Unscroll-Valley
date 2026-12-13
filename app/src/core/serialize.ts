/**
 * Opslaan en herstellen van een kaart als JSON.
 *
 * Bij het herstellen wordt alles opnieuw door de regels gehaald (grond, dan
 * paden, dan items). Een beschadigd of handmatig aangepast bestand levert zo
 * nooit een ongeldige kaart op: wat niet mag, wordt overgeslagen en gemeld.
 */
import { GRASS_VARIANTS, isItemTypeId } from './catalog';
import { isTree } from './forest';
import { hex, hexKey } from './hex';
import { StadMap, WATER, emptyMap, grass, placeItem, placePath, setTerrain } from './map';

export const SAVE_FORMAT = 'stadje-kaart';
export const SAVE_VERSION = 1;

/** Grond: [q, r, soort, variant, pad, boom?, draaiing?] met soort 'g' (gras) of 'w' (water). */
type SavedCell = [number, number, 'g' | 'w', number, 0 | 1, string?, number?];
/** Item: [type, q, r, draaiing], met daarachter de bouwfase bij items met fases. */
type SavedItem = [string, number, number, number] | [string, number, number, number, number];

export type SaveFile = {
  format: typeof SAVE_FORMAT;
  version: number;
  savedAt: string;
  cells: SavedCell[];
  items: SavedItem[];
};

export function toSaveFile(map: StadMap, now = new Date()): SaveFile {
  const cells: SavedCell[] = [...map.cells.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, cell]) => {
      const [q, r] = key.split(',').map(Number);
      if (cell.terrain.kind === 'gras' && cell.stump) return [q, r, 'g', cell.terrain.variant, 0, cell.stump.type, cell.stump.rotation];
      return cell.terrain.kind === 'gras'
        ? [q, r, 'g', cell.terrain.variant, cell.path ? 1 : 0]
        : [q, r, 'w', 0, cell.path ? 1 : 0];
    });
  // items in plaatsingsvolgorde, zodat ids na herstel gelijk oplopen
  const items: SavedItem[] = [...map.items.values()]
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
    .map((i) => (i.stage === undefined ? [i.type, i.anchor.q, i.anchor.r, i.rotation] : [i.type, i.anchor.q, i.anchor.r, i.rotation, i.stage]));
  return { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: now.toISOString(), cells, items };
}

export function serializeMap(map: StadMap, now = new Date()): string {
  return JSON.stringify(toSaveFile(map, now));
}

export type LoadResult =
  | { ok: true; map: StadMap; warnings: string[] }
  | { ok: false; error: string };

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

export function deserializeMap(text: string): LoadResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Het bestand is geen geldige JSON.' };
  }
  if (!data || typeof data !== 'object') return { ok: false, error: 'Het bestand bevat geen kaart.' };
  const file = data as Partial<SaveFile>;
  if (file.format !== SAVE_FORMAT) return { ok: false, error: 'Dit is geen Stadje-kaart.' };
  if (!isInt(file.version) || file.version > SAVE_VERSION) {
    return { ok: false, error: `Onbekende versie ${String(file.version)}; werk de app bij.` };
  }
  if (!Array.isArray(file.cells) || !Array.isArray(file.items)) {
    return { ok: false, error: 'De kaart mist grond of items.' };
  }

  const warnings: string[] = [];
  let map = emptyMap();
  const paths: { q: number; r: number }[] = [];
  const seen = new Set<string>();

  for (const raw of file.cells) {
    if (!Array.isArray(raw) || raw.length < 5) {
      warnings.push('Onleesbare grondtegel overgeslagen.');
      continue;
    }
    const [q, r, kind, variant, path, tree, rotation] = raw as unknown[];
    if (!isInt(q) || !isInt(r) || (kind !== 'g' && kind !== 'w')) {
      warnings.push('Onleesbare grondtegel overgeslagen.');
      continue;
    }
    const h = hex(q, r);
    if (seen.has(hexKey(h))) {
      warnings.push(`Dubbele grondtegel op ${hexKey(h)} overgeslagen.`);
      continue;
    }
    seen.add(hexKey(h));
    const v = isInt(variant) && variant >= 0 && variant < GRASS_VARIANTS ? variant : undefined;
    const res = setTerrain(map, h, kind === 'g' ? grass(h, v) : WATER);
    if (res.ok) map = res.map;
    if (res.ok && kind === 'g' && !path && typeof tree === 'string' && isTree(tree) && isInt(rotation)) {
      const cells = new Map(map.cells);
      cells.set(hexKey(h), { ...cells.get(hexKey(h))!, stump: { type: tree, rotation: rotation % 6 } });
      map = { ...map, cells };
    }
    if (path === 1) paths.push(h);
  }

  for (const h of paths) {
    const res = placePath(map, h);
    if (res.ok) map = res.map;
    else warnings.push(`Pad op ${hexKey(h)} overgeslagen: ${res.reason}`);
  }

  for (const raw of file.items) {
    if (!Array.isArray(raw) || raw.length < 4) {
      warnings.push('Onleesbaar item overgeslagen.');
      continue;
    }
    const [type, q, r, rot, stage] = raw as unknown[];
    if (!isItemTypeId(type) || !isInt(q) || !isInt(r) || !isInt(rot)) {
      warnings.push(`Onbekend item ${JSON.stringify(type)} overgeslagen.`);
      continue;
    }
    // oudere bestanden hebben geen bouwfase: dan staat het gebouw er af
    const res = placeItem(map, type, hex(q, r), rot, isInt(stage) ? stage : undefined);
    if (res.ok) map = res.map;
    else warnings.push(`${type} op ${q},${r} overgeslagen: ${res.reason}`);
  }

  return { ok: true, map, warnings };
}
