import { ITEMS, ItemDef, ItemTypeId, GRASS_VARIANTS } from './catalog';
import {
  DIRS,
  Dir,
  Hex,
  addHex,
  hexKey,
  neighbor,
  rotateDir,
  rotateHex,
} from './hex';

export type Terrain = { readonly kind: 'gras'; readonly variant: number } | { readonly kind: 'water' };

export type Cell = {
  readonly stump?: { type: import('./forest').Tree; rotation: number };
  readonly terrain: Terrain;
  readonly path: boolean;
  /** Pad: met welke kanten verbonden (6 bits). Leeg = overal (oude paden), zie core/paths.ts. */
  readonly links?: number;
};

export type Placed = {
  readonly id: string;
  readonly type: ItemTypeId;
  readonly anchor: Hex;
  /** 0..5, aantal stappen van 60 graden tegen de klok in. */
  readonly rotation: number;
  /** Bouwfase, alleen bij items met `stages` (zie catalog). */
  readonly stage?: number;
  readonly food?: Readonly<{ vis: number; graan: number; brood: number }>;
};

export type StadMap = {
  readonly cells: ReadonlyMap<string, Cell>;
  readonly items: ReadonlyMap<string, Placed>;
  readonly nextId: number;
  /** Klussen die de bewoners nog moeten doen (core/jobs.ts). */
  readonly jobs?: readonly import('./jobs').Job[];
};

export type Result =
  | { readonly ok: true; readonly map: StadMap; readonly changed: boolean }
  | { readonly ok: false; readonly reason: string };

export function emptyMap(): StadMap {
  return { cells: new Map(), items: new Map(), nextId: 1 };
}

const ok = (map: StadMap, changed = true): Result => ({ ok: true, map, changed });
const fail = (reason: string): Result => ({ ok: false, reason });

// ---------------------------------------------------------------------------
// Opvragen

export function cellAt(map: StadMap, h: Hex): Cell | undefined {
  return map.cells.get(hexKey(h));
}

export function isLand(map: StadMap, h: Hex): boolean {
  return cellAt(map, h)?.terrain.kind === 'gras';
}

export function isWater(map: StadMap, h: Hex): boolean {
  return cellAt(map, h)?.terrain.kind === 'water';
}

export function def(item: Pick<Placed, 'type'>): ItemDef {
  return ITEMS[item.type];
}

export function footprintOf(item: Pick<Placed, 'type' | 'anchor' | 'rotation'>): Hex[] {
  return ITEMS[item.type].footprint.map((o) => addHex(item.anchor, rotateHex(o, item.rotation)));
}

/** Richtingen (vanaf het anker) waarin het item op het padennet aansluit. */
export function connectorsOf(item: Pick<Placed, 'type' | 'rotation'>): Dir[] {
  return ITEMS[item.type].connectors.map((d) => rotateDir(d, item.rotation));
}

/** Landhoofden van een brug: de hexen waar hij aan land komt. */
export function abutmentsOf(item: Pick<Placed, 'type' | 'anchor' | 'rotation'>): Hex[] {
  if (ITEMS[item.type].category !== 'brug') return [];
  return connectorsOf(item).map((d) => neighbor(item.anchor, d));
}

const occupancyCache = new WeakMap<ReadonlyMap<string, Placed>, Map<string, string>>();

/** Index hexsleutel -> item-id, afgeleid van de items (nooit los opgeslagen). */
export function occupancy(map: StadMap): ReadonlyMap<string, string> {
  let occ = occupancyCache.get(map.items);
  if (!occ) {
    occ = new Map();
    for (const item of map.items.values()) {
      for (const h of footprintOf(item)) occ.set(hexKey(h), item.id);
    }
    occupancyCache.set(map.items, occ);
  }
  return occ;
}

export function itemAt(map: StadMap, h: Hex): Placed | undefined {
  const id = occupancy(map).get(hexKey(h));
  return id === undefined ? undefined : map.items.get(id);
}

/** Bruggen die op deze hex aan land komen. */
export function bridgesRestingOn(map: StadMap, h: Hex): Placed[] {
  const out: Placed[] = [];
  for (const item of map.items.values()) {
    if (abutmentsOf(item).some((a) => hexKey(a) === hexKey(h))) out.push(item);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Gras

const VARIANT_WEIGHTS = [10, 8, 23, 20, 10, 5]; // verdeling uit de Molenwaard

/** Vaste, natuurlijk ogende grasvariant per hex. */
export function grassVariantFor(h: Hex): number {
  let x = Math.imul(h.q | 0, 73856093) ^ Math.imul(h.r | 0, 19349663);
  x = Math.imul(x ^ (x >>> 13), 0x5bd1e995);
  x ^= x >>> 15;
  const total = VARIANT_WEIGHTS.reduce((a, b) => a + b, 0);
  let n = (x >>> 0) % total;
  for (let i = 0; i < VARIANT_WEIGHTS.length; i++) {
    if (n < VARIANT_WEIGHTS[i]) return i;
    n -= VARIANT_WEIGHTS[i];
  }
  return 0;
}

export function grass(h: Hex, variant?: number): Terrain {
  const v = variant ?? grassVariantFor(h);
  return { kind: 'gras', variant: ((v % GRASS_VARIANTS) + GRASS_VARIANTS) % GRASS_VARIANTS };
}

export const WATER: Terrain = { kind: 'water' };

// ---------------------------------------------------------------------------
// Regels

function describe(item: Placed): string {
  return ITEMS[item.type].name;
}

/** Waarom mag dit item hier niet staan? null = het mag. */
// Het model kijkt bij rotatie nul langs +Y, naar de tweede hexrand.
export function dockWater(item: Pick<Placed, 'anchor' | 'rotation'>): Hex {
  return neighbor(item.anchor, rotateDir(1, item.rotation));
}

export function dockRotation(map: StadMap, anchor: Hex, preferred: number): number | undefined {
  for (const step of DIRS) {
    const rotation = (preferred + step + 6) % 6;
    const water = dockWater({ anchor, rotation });
    if (isWater(map, water) && !itemAt(map, water)) return rotation;
  }
}

function hasDock(map: StadMap, at: Hex) {
  return DIRS.some(dir => {
    const tent = itemAt(map, neighbor(at, dir));
    return tent?.type === 'vistent' && hexKey(dockWater(tent)) === hexKey(at);
  });
}

export function checkItemPlacement(
  map: StadMap,
  type: ItemTypeId,
  anchor: Hex,
  rotation: number,
  ignoreId?: string,
): string | null {
  const d = ITEMS[type];
  if (type === 'vistent' && dockRotation(map, anchor, rotation) === undefined) return 'Zet het visserstentje op gras naast open water.';
  if (type === 'brug' && hasDock(map, anchor)) return 'Hier ligt een vissteiger.';
  const candidate = { type, anchor, rotation };
  const cells = footprintOf(candidate);
  for (const h of cells) {
    const cell = cellAt(map, h);
    if (!cell) return 'Hier is nog geen grond.';
    if (d.surface === 'land' && cell.terrain.kind !== 'gras') {
      return `${d.name} kan alleen op land staan.`;
    }
    if (d.surface === 'water' && cell.terrain.kind !== 'water') {
      return 'Een brug kan alleen over water.';
    }
    if (cell.path) return 'Hier ligt een pad. Haal dat eerst weg.';
    if (map.jobs?.some(j => j.kind === 'pad' && hexKey(j.at) === hexKey(h))) return 'Hier is al een pad gepland.';
    const other = itemAt(map, h);
    if (other && other.id !== ignoreId) return `Deze plek is al bezet door ${describe(other)}.`;
    const resting = bridgesRestingOn(map, h).filter((b) => b.id !== ignoreId);
    if (resting.length > 0) return 'Hier komt een brug aan land. Houd deze plek vrij.';
  }
  if (d.category === 'brug') {
    for (const a of abutmentsOf(candidate)) {
      const cell = cellAt(map, a);
      if (!cell || cell.terrain.kind !== 'gras') {
        return 'Een brug heeft aan beide kanten land nodig.';
      }
      const other = itemAt(map, a);
      if (other && other.id !== ignoreId) {
        return `Het landhoofd is bezet door ${describe(other)}.`;
      }
    }
  }
  return null;
}

export function checkTerrainChange(map: StadMap, h: Hex, terrain: Terrain): string | null {
  const cell = cellAt(map, h);
  if (!cell || cell.terrain.kind === terrain.kind) return null;
  const item = itemAt(map, h);
  if (item) return `Haal eerst ${describe(item)} weg.`;
  if (terrain.kind === 'gras' && hasDock(map, h)) return 'Verplaats eerst het visserstentje.';
  if (terrain.kind === 'water') {
    if (cell.path) return 'Haal eerst het pad weg.';
    if (bridgesRestingOn(map, h).length > 0) return 'Hier rust een brug op.';
  }
  return null;
}

export function checkPath(map: StadMap, h: Hex): string | null {
  const cell = cellAt(map, h);
  if (!cell) return 'Hier is nog geen grond.';
  if (cell.terrain.kind !== 'gras') return 'Een pad kan niet over water. Gebruik een brug.';
  const item = itemAt(map, h);
  if (item) return `Deze plek is al bezet door ${describe(item)}.`;
  return null;
}

// ---------------------------------------------------------------------------
// Bewerkingen

function withCells(map: StadMap, edit: (cells: Map<string, Cell>) => void): StadMap {
  const cells = new Map(map.cells);
  edit(cells);
  return { ...map, cells };
}

function withItems(map: StadMap, edit: (items: Map<string, Placed>) => void, nextId = map.nextId): StadMap {
  const items = new Map(map.items);
  edit(items);
  return { ...map, items, nextId };
}

export function setTerrain(map: StadMap, h: Hex, terrain: Terrain): Result {
  const reason = checkTerrainChange(map, h, terrain);
  if (reason) return fail(reason);
  const key = hexKey(h);
  const cell = map.cells.get(key);
  if (cell && sameTerrain(cell.terrain, terrain)) return ok(map, false);
  return ok(withCells(map, (cells) => cells.set(key, { terrain, path: cell?.path ?? false })));
}

function sameTerrain(a: Terrain, b: Terrain): boolean {
  if (a.kind !== b.kind) return false;
  return a.kind === 'water' || a.variant === (b as { variant: number }).variant;
}

export function placePath(map: StadMap, h: Hex): Result {
  const reason = checkPath(map, h);
  if (reason) return fail(reason);
  const key = hexKey(h);
  const cell = map.cells.get(key)!;
  if (cell.path) return ok(map, false);
  return ok(withCells(map, (cells) => cells.set(key, { terrain: cell.terrain, path: true })));
}

export function removePath(map: StadMap, h: Hex): Result {
  const key = hexKey(h);
  const cell = map.cells.get(key);
  if (!cell?.path) return ok(map, false);
  return ok(withCells(map, (cells) => cells.set(key, { ...cell, path: false })));
}

export function placeItem(
  map: StadMap,
  type: ItemTypeId,
  anchor: Hex,
  rotation = 0,
  stage?: number,
): Result & { id?: string } {
  if (type === 'vistent') rotation = dockRotation(map, anchor, rotation) ?? rotation;
  const rot = ((rotation % 6) + 6) % 6;
  const reason = checkItemPlacement(map, type, anchor, rot);
  if (reason) return fail(reason);
  const id = `i${map.nextId}`;
  const stages = ITEMS[type].stages;
  // zonder opgegeven fase staat het er af (startkaarten, oude opslag); de bouwsandbox begint bij 0
  const placed: Placed = stages
    ? { id, type, anchor, rotation: rot, stage: clampStage(stage ?? ITEMS[type].ready ?? 0, stages.length) }
    : { id, type, anchor, rotation: rot };
  const occupied = footprintOf(placed);
  if (occupied.some(h => cellAt(map, h)?.stump)) {
    map = withCells(map, cells => {
      for (const h of occupied) {
        const c = cells.get(hexKey(h))!;
        if (c.stump) cells.set(hexKey(h), { terrain: c.terrain, path: c.path });
      }
    });
  }
  const next = withItems(map, (items) => items.set(id, placed), map.nextId + 1);
  return { ok: true, map: next, changed: true, id };
}

function clampStage(stage: number, count: number) {
  return Math.min(Math.max(0, Math.round(stage)), count - 1);
}

/** Huidige bouwfase; items zonder fases tellen als af. */
export function stageOf(item: Pick<Placed, 'type' | 'stage'>): number {
  const stages = ITEMS[item.type].stages;
  return stages ? clampStage(item.stage ?? 0, stages.length) : 0;
}

/** Kunnen bewoners er al naar binnen? Een bouwplek of steiger nog niet. */
export function isReady(item: Pick<Placed, 'type' | 'stage'>): boolean {
  const d = ITEMS[item.type];
  return !d.stages || stageOf(item) >= (d.ready ?? 0);
}

/** Zet een item met bouwfases een of meer fases verder (of terug). */
export function advanceStage(map: StadMap, id: string, steps = 1): Result {
  const item = map.items.get(id);
  if (!item) return fail('Dit item bestaat niet meer.');
  const stages = ITEMS[item.type].stages;
  if (!stages) return fail(`${ITEMS[item.type].name} heeft geen bouwfases.`);
  const stage = clampStage(stageOf(item) + steps, stages.length);
  if (stage === stageOf(item)) return ok(map, false);
  return ok(withItems(map, (items) => items.set(id, { ...item, stage })));
}

export function removeItem(map: StadMap, id: string): Result {
  if (!map.items.has(id)) return ok(map, false);
  return ok(withItems(map, (items) => items.delete(id)));
}

/**
 * Draai een item een stap verder. Bij een brug of een item met een grote
 * voetafdruk worden ongeldige standen overgeslagen.
 */
export function rotateItem(map: StadMap, id: string, steps = 1): Result {
  const item = map.items.get(id);
  if (!item) return fail('Dit item bestaat niet meer.');
  const dir = steps >= 0 ? 1 : -1;
  let firstReason: string | null = null;
  for (let i = 1; i < 6; i++) {
    const rotation = (((item.rotation + dir * i) % 6) + 6) % 6;
    if (item.type === 'vistent' && dockRotation(map, item.anchor, rotation) !== rotation) {
      firstReason = 'De steiger moet naar open water wijzen.';
      continue;
    }
    const reason = checkItemPlacement(map, item.type, item.anchor, rotation, id);
    if (!reason) {
      return ok(withItems(map, (items) => items.set(id, { ...item, rotation })));
    }
    firstReason ??= reason;
  }
  return fail(`Draaien kan hier niet: ${firstReason}`);
}

/** Verplaats een item naar een nieuwe plek (en stand). Fase, voorraad en id blijven gelijk. */
export function moveItem(map: StadMap, id: string, anchor: Hex, rotation: number): Result {
  const item = map.items.get(id);
  if (!item) return fail('Dit item bestaat niet meer.');
  if (item.type === 'vistent') rotation = dockRotation(map, anchor, rotation) ?? rotation;
  if (hexKey(item.anchor) === hexKey(anchor) && item.rotation === rotation) return ok(map, false);
  const reason = checkItemPlacement(map, item.type, anchor, rotation, id);
  if (reason) return fail(reason);
  return ok(withItems(map, (items) => items.set(id, { ...item, anchor, rotation })));
}

/** Verwijder grond met alles wat erop staat of erop rust. */
export function removeTerrain(map: StadMap, h: Hex): Result {
  if (hasDock(map, h)) return fail('Verplaats eerst het visserstentje.');
  const key = hexKey(h);
  if (!map.cells.has(key)) return ok(map, false);
  const doomed = new Set<string>();
  const item = itemAt(map, h);
  if (item) doomed.add(item.id);
  for (const b of bridgesRestingOn(map, h)) doomed.add(b.id);
  let next = map;
  if (doomed.size > 0) next = withItems(next, (items) => doomed.forEach((id) => items.delete(id)));
  next = withCells(next, (cells) => cells.delete(key));
  return ok(next);
}

export type RemovedLayer = 'item' | 'pad' | 'grond' | null;

/** De gum: haalt de bovenste laag weg (item, dan pad, dan grond). */
export function removeTop(map: StadMap, h: Hex): Result & { removed?: RemovedLayer } {
  const item = itemAt(map, h);
  if (item) return { ...(removeItem(map, item.id) as Extract<Result, { ok: true }>), removed: 'item' };
  if (cellAt(map, h)?.path) return { ...(removePath(map, h) as Extract<Result, { ok: true }>), removed: 'pad' };
  if (cellAt(map, h)) return { ...(removeTerrain(map, h) as Extract<Result, { ok: true }>), removed: 'grond' };
  return { ok: true, map, changed: false, removed: null };
}

/** Controleer of een volledige kaart aan alle regels voldoet. Geeft fouten terug. */
export function validateMap(map: StadMap): string[] {
  const errors: string[] = [];
  const seen = new Map<string, string>();
  for (const item of map.items.values()) {
    for (const h of footprintOf(item)) {
      const k = hexKey(h);
      const prev = seen.get(k);
      if (prev) errors.push(`Overlap op ${k}: ${prev} en ${item.id}.`);
      seen.set(k, item.id);
    }
  }
  for (const item of map.items.values()) {
    const reason = checkItemPlacement(map, item.type, item.anchor, item.rotation, item.id);
    if (reason) errors.push(`${item.id} (${item.type}) op ${hexKey(item.anchor)}: ${reason}`);
  }
  for (const [k, cell] of map.cells) {
    if (cell.path && cell.terrain.kind !== 'gras') errors.push(`Pad op water bij ${k}.`);
  }
  return errors;
}
