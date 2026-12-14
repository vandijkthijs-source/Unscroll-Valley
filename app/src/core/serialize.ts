import { storeFood } from './fishing';
/**
 * Opslaan en herstellen van een kaart als JSON.
 *
 * Bij het herstellen wordt alles opnieuw door de regels gehaald (grond, dan
 * paden, dan items). Een beschadigd of handmatig aangepast bestand levert zo
 * nooit een ongeldige kaart op: wat niet mag, wordt overgeslagen en gemeld.
 */
import { GRASS_VARIANTS, isItemTypeId } from './catalog';
import { isTree } from './forest';
import { DIRS, Dir, hex, hexKey } from './hex';
import { Job, TileChange, addJob } from './jobs';
import { ALL_LINKS, startLinks } from './paths';
import { StadMap, WATER, emptyMap, grass, itemAt, placeItem, placePath, setTerrain } from './map';

export const SAVE_FORMAT = 'stadje-kaart';
export const SAVE_VERSION = 1;

/**
 * Grond: [q, r, soort, variant, pad, boom?, draaiing?] met soort 'g' (gras) of 'w' (water).
 * Pad: 0 geen, 1 sluit overal aan, 2 + verbindingen (6 bits) bij een pad met eigen verbindingen.
 */
type SavedCell = [number, number, 'g' | 'w', number, number, string?, number?];
/** Item: [type, q, r, draaiing], met daarachter de bouwfase bij items met fases. */
type SavedItem = [string, number, number, number] | [string, number, number, number, number]
  | [string, number, number, number, null, number, number, number];

export type SaveFile = {
  format: typeof SAVE_FORMAT;
  version: number;
  savedAt: string;
  cells: SavedCell[];
  items: SavedItem[];
  /** Klussen: ['weg', q, r], ['tegel', q, r, verandering] of ['pad', q, r, vanQ|null, vanR|null, naarQ?, naarR?]. */
  jobs?: (['weg', number, number] | ['tegel', number, number, TileChange] | (string | number | null)[])[];
};

export function toSaveFile(map: StadMap, now = new Date()): SaveFile {
  const cells: SavedCell[] = [...map.cells.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, cell]) => {
      const [q, r] = key.split(',').map(Number);
      if (cell.terrain.kind === 'gras' && cell.stump) return [q, r, 'g', cell.terrain.variant, 0, cell.stump.type, cell.stump.rotation];
      return cell.terrain.kind === 'gras'
        ? [q, r, 'g', cell.terrain.variant, cell.path ? (cell.links === undefined ? 1 : 2 + cell.links) : 0]
        : [q, r, 'w', 0, cell.path ? 1 : 0];
    });
  // items in plaatsingsvolgorde, zodat ids na herstel gelijk oplopen
  const items: SavedItem[] = [...map.items.values()]
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)))
    .map((i) => i.food
      ? [i.type, i.anchor.q, i.anchor.r, i.rotation, null, i.food.vis, i.food.graan, i.food.brood]
      : (i.stage === undefined ? [i.type, i.anchor.q, i.anchor.r, i.rotation] : [i.type, i.anchor.q, i.anchor.r, i.rotation, i.stage]));
  const file: SaveFile = { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: now.toISOString(), cells, items };
  if (map.jobs?.length) {
    file.jobs = map.jobs.map((j) => (j.kind === 'weg' ? ['weg', j.at.q, j.at.r]
      : j.kind === 'pad' ? ['pad', j.at.q, j.at.r, j.from?.q ?? null, j.from?.r ?? null, ...(j.to ? [j.to.q, j.to.r] : [])]
        : j.kind === 'knip' ? ['knip', j.at.q, j.at.r, j.to.q, j.to.r]
        : ['tegel', j.at.q, j.at.r, j.change]));
  }
  return file;
}

export function serializeMap(map: StadMap, now = new Date()): string {
  return JSON.stringify(toSaveFile(map, now));
}

export type LoadResult =
  | { ok: true; map: StadMap; warnings: string[] }
  | { ok: false; error: string };

const isInt = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);

/** Een bewaarde verbinding terugzetten, ook als de buur (nog) geen pad is. */
function forceLink(map: StadMap, h: { q: number; r: number }, d: Dir): StadMap {
  const cell = map.cells.get(hexKey(h));
  if (!cell?.path) return map;
  const cells = new Map(map.cells);
  cells.set(hexKey(h), { ...cell, links: (cell.links ?? 0) | (1 << d) });
  return { ...map, cells };
}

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
  const paths: { h: { q: number; r: number }; links?: number }[] = [];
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
    if (path === 1) paths.push({ h });
    else if (isInt(path) && path >= 2 && path <= 2 + ALL_LINKS) paths.push({ h, links: path - 2 });
  }

  for (const { h, links } of paths) {
    const res = placePath(map, h);
    if (!res.ok) {
      warnings.push(`Pad op ${hexKey(h)} overgeslagen: ${res.reason}`);
      continue;
    }
    map = links === undefined ? res.map : startLinks(res.map, h);
    for (const d of DIRS) if (links && links & (1 << d)) map = forceLink(map, h, d);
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
    if (res.ok) {
      map = res.map;
      if (type === 'voedsel' && raw.length >= 8) {
        const count = (n: unknown) => isInt(n) && Number.isSafeInteger(n) && n >= 0 ? n : 0;
        map = storeFood(map, itemAt(map, hex(q, r))!.id, { vis: count(raw[5]), graan: count(raw[6]), brood: count(raw[7]) });
      }
    } else warnings.push(`${type} op ${q},${r} overgeslagen: ${res.reason}`);
  }

  for (const raw of Array.isArray(file.jobs) ? file.jobs : []) {
    if (!Array.isArray(raw) || !isInt(raw[1]) || !isInt(raw[2])) continue;
    const at = hex(raw[1], raw[2]);
    const job: Job | null = raw[0] === 'weg' ? { kind: 'weg', at }
      : raw[0] === 'knip' && isInt(raw[3]) && isInt(raw[4]) ? { kind: 'knip', at, to: hex(raw[3], raw[4]) }
      : raw[0] === 'pad' ? {
        kind: 'pad', at,
        ...(isInt(raw[3]) && isInt(raw[4]) ? { from: hex(raw[3], raw[4]) } : {}),
        ...(isInt(raw[5]) && isInt(raw[6]) ? { to: hex(raw[5], raw[6]) } : {}),
      }
      : raw[0] === 'tegel' && ['pad', 'water', 'gras'].includes(raw[3] as string) ? { kind: 'tegel', at, change: raw[3] as TileChange } : null;
    const res = job && addJob(map, job);
    if (res?.ok) map = res.map;
  }

  return { ok: true, map, warnings };
}
