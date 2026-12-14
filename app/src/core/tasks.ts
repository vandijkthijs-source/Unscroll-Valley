/**
 * Taken en schaduwen (zie docs/taken-wachtrij.md).
 *
 * Bij het kampvuur zet je schaduwen neer: een huisje, een boom om te planten, een boom
 * om te kappen, nevel om te verkennen. Tijdens het rusten werken de bewoners de schaduwen
 * af in de volgorde waarin je ze neerzette. Werk = rustminuten × bewoners; bewoners werken
 * in ploegen van twee, en elke ploeg doet één schaduw tegelijk.
 *
 * Nieuwe taak of andere prijs? Alleen BALANS en TASKS hieronder aanpassen.
 * Alles hier is puur en getest (core/__tests__/tasks.test.ts).
 */
import { ITEMS, ItemTypeId } from './catalog';
import { Cut, isTree, mistBorder } from './forest';
import { Hex, hex, hexKey, parseHexKey } from './hex';
import { Placed, StadMap, WATER, advanceStage, cellAt, checkItemPlacement, checkPath, checkTerrainChange, grass, itemAt, isReady, placePath, placeItem, removeItem, setTerrain, stageOf } from './map';

// ---------------------------------------------------------------------------
// Balans: alle getallen op één plek

export const BALANS = {
  /** Bewoners in een ploeg; elke ploeg doet één taak tegelijk. */
  ploeg: 2,
  /** Bewoners waarmee je begint, en wat een af huis erbij geeft. */
  startBewoners: 2,
  bewonersPerHuis: { sprokkelhut: 1, lindenhuisje: 2, huis_trapgevel: 4 } as Partial<Record<ItemTypeId, number>>,
  /** Werk (bewonerminuten) en hout per bouwwerk. */
  bouwen: {
    lindenhuisje: { work: 30, wood: 15 },
    brug: { work: 60, wood: 40 },
    houtstapel: { work: 4, wood: 0 },
  } as Partial<Record<ItemTypeId, { work: number; wood: number }>>,
  /** Weghalen (kappen): werk en houtopbrengst per soort; een stronk heet 'stronk'. */
  weghalen: {
    boom: { work: 10, oogst: 5 },
    struweel_els: { work: 4, oogst: 1 },
    veldbloemen: { work: 2, oogst: 0 },
    zwerfkeien: { work: 6, oogst: 0 },
    stronk: { work: 3, oogst: 0 },
    anders: { work: 5, oogst: 0 },
  } as Record<string, { work: number; oogst: number }>,
  /** Gebouwen zonder eigen prijs. */
  bouwenAnders: { work: 40, wood: 20 },
  pad: { work: 3, wood: 0 },
  planten: { work: 10, wood: 0 },
  /** Planten per soort (anders: planten). */
  natuur: {
    veldbloemen: { work: 2, wood: 0 },
    struweel_els: { work: 4, wood: 0 },
    struweel_linde: { work: 4, wood: 0 },
    zwerfkeien: { work: 12, wood: 0 },
    zomereik: { work: 30, wood: 0 },
    els: { work: 24, wood: 0 },
    linde: { work: 30, wood: 0 },
  } as Partial<Record<ItemTypeId, { work: number; wood: number }>>,
  /** Een tegel gras of water leggen (ook nieuwe grond aan de rand). */
  grond: { gras: { work: 6, wood: 0 }, water: { work: 10, wood: 0 } },
  verkennen: { work: 15, wood: 0 },
  /** Een ploeg zonder taak spaart energie op: zoveel werk per ploegminuut, voor een volgende ronde. */
  sparen: 2,
  /** Hoeveel hout er past: bij het vuur, en per houtstapel. Meer hout gaat verloren. */
  opslag: { kampvuur: 10, houtstapel: 30 } as Partial<Record<ItemTypeId, number>>,
} as const;

// ---------------------------------------------------------------------------
// Schaduwen

export type TaskKind = 'bouwen' | 'planten' | 'kappen' | 'pad' | 'grond' | 'verkennen';

/** Grond die je kunt leggen: nieuwe tegels, of gras ↔ water. */
export type Ground = 'gras' | 'water';

export type Blueprint = {
  readonly id: string;
  readonly kind: TaskKind;
  /** Bouwen: het gebouw. Planten: de boomsoort. Kappen: wat er weg moet (geen = een stronk). Pad en verkennen: geen. */
  readonly type?: ItemTypeId;
  readonly q: number;
  readonly r: number;
  readonly rotation: number;
  /** Werk dat er al in zit. */
  readonly done: number;
  /** Bouwen: de bouwplek staat op de kaart (en het hout is betaald). */
  readonly site?: string;
  /** Grond: wat er komt te liggen. */
  readonly ground?: Ground;
};

export type Cost = { readonly work: number; readonly wood: number };

type TaskDef = {
  readonly label: string;
  readonly glyph: string;
  cost(bp: Blueprint): Cost;
  /** Waarom deze schaduw hier niet kan, of null. Ook gebruikt om te zien of de ploeg kan beginnen. */
  check(map: StadMap, bp: Blueprint): string | null;
  /** Hoe de kaart eruitziet als de taak af is. */
  finish(map: StadMap, bp: Blueprint): { map: StadMap; wood?: number; cut?: Cut; found?: Hex[] };
};

const at = (bp: Pick<Blueprint, 'q' | 'r'>) => hex(bp.q, bp.r);

function placed(map: StadMap, type: ItemTypeId, bp: Blueprint, stage?: number): StadMap | null {
  const res = placeItem(map, type, at(bp), bp.rotation, stage);
  return res.ok ? res.map : null;
}

export const TASKS: Record<TaskKind, TaskDef> = {
  bouwen: {
    label: 'Bouwen',
    glyph: '🔨',
    cost: (bp) => (bp.type && BALANS.bouwen[bp.type]) || BALANS.bouwenAnders,
    check: (map, bp) => {
      if (bp.site) return map.items.has(bp.site) ? null : 'De bouwplek is weg.';
      return bp.type ? checkItemPlacement(map, bp.type, at(bp), bp.rotation) : 'Geen gebouw gekozen.';
    },
    finish: (map, bp) => {
      const item = bp.site ? map.items.get(bp.site) : undefined;
      if (item) return { map: toStage(map, item, ITEMS[item.type].ready ?? 0) };
      return { map: (bp.type && placed(map, bp.type, bp)) || map };
    },
  },
  planten: {
    label: 'Planten',
    glyph: '🌱',
    cost: (bp) => (bp.type && BALANS.natuur[bp.type]) || BALANS.planten,
    check: (map, bp) => (bp.type ? checkItemPlacement(map, bp.type, at(bp), bp.rotation) : 'Geen boom gekozen.'),
    finish: (map, bp) => ({ map: (bp.type && placed(map, bp.type, bp)) || map }),
  },
  kappen: {
    label: 'Weghalen',
    glyph: '🪓',
    cost: (bp) => ({ work: clearing(bp).work, wood: 0 }),
    check: (map, bp) => (clearable(map, at(bp)) ? null : 'Hier staat niets om weg te halen.'),
    finish: (map, bp) => {
      const item = clearable(map, at(bp));
      if (!item) return { map };
      if (item === 'stronk') {
        const cells = new Map(map.cells);
        const key = hexKey(at(bp));
        const cell = cells.get(key)!;
        cells.set(key, { terrain: cell.terrain, path: cell.path });
        return { map: { ...map, cells } };
      }
      const res = removeItem(map, item.id);
      if (!res.ok) return { map };
      const wood = clearing(bp).oogst;
      if (!isTree(item.type)) return { map: res.map, wood };
      // een gekapte boom laat een stronk achter
      const cells = new Map(res.map.cells);
      const key = hexKey(item.anchor);
      cells.set(key, { ...cells.get(key)!, stump: { type: item.type as Cut['type'], rotation: item.rotation } });
      return {
        map: { ...res.map, cells },
        wood,
        cut: { type: item.type as Cut['type'], anchor: item.anchor, rotation: item.rotation },
      };
    },
  },
  pad: {
    label: 'Pad',
    glyph: '🟫',
    cost: () => BALANS.pad,
    check: (map, bp) => checkPath(map, at(bp)) ?? (cellAt(map, at(bp))?.path ? 'Hier ligt al een pad.' : null),
    finish: (map, bp) => {
      const res = placePath(map, at(bp));
      return { map: res.ok ? res.map : map };
    },
  },
  grond: {
    label: 'Grond',
    glyph: '🟩',
    cost: (bp) => BALANS.grond[bp.ground ?? 'gras'],
    check: (map, bp) => {
      const h = at(bp);
      const cell = cellAt(map, h);
      const want = bp.ground ?? 'gras';
      if (cell?.terrain.kind === want) return want === 'gras' ? 'Hier is al gras.' : 'Hier is al water.';
      // nieuwe tegels alleen aan de rand van wat er al is
      if (!cell && !mistBorder(map).some((m) => hexKey(m) === hexKey(h))) return 'Leg grond aan de rand.';
      return checkTerrainChange(map, h, want === 'water' ? WATER : grass(h));
    },
    finish: (map, bp) => {
      const h = at(bp);
      const res = setTerrain(map, h, bp.ground === 'water' ? WATER : grass(h));
      return res.ok ? { map: res.map, found: cellAt(map, h) ? [] : [h] } : { map };
    },
  },
  verkennen: {
    label: 'Verkennen',
    glyph: '🧭',
    cost: () => BALANS.verkennen,
    check: (map, bp) => (mistBorder(map).some((h) => hexKey(h) === hexKey(at(bp))) ? null : 'Verken aan de rand van de nevel.'),
    finish: (map, bp) => {
      const res = setTerrain(map, at(bp), grass(at(bp)));
      return res.ok ? { map: res.map, found: [at(bp)] } : { map };
    },
  },
};

/** Wat je op deze tegel kunt weghalen: natuur (bomen, struiken, bloemen, keien) of een stronk. */
function clearable(map: StadMap, h: Hex): Placed | 'stronk' | undefined {
  const item = itemAt(map, h);
  if (item) return ITEMS[item.type].category === 'natuur' ? item : undefined;
  return cellAt(map, h)?.stump ? 'stronk' : undefined;
}

function clearing(bp: Pick<Blueprint, 'type'>) {
  const w = BALANS.weghalen;
  if (!bp.type) return w.stronk;
  return isTree(bp.type) ? w.boom : w[bp.type] ?? w.anders;
}

/** Hout dat een taak oplevert als hij af is. */
export function yieldOf(bp: Blueprint): number {
  return bp.kind === 'kappen' ? clearing(bp).oogst : 0;
}

function toStage(map: StadMap, item: Placed, stage: number): StadMap {
  const steps = stage - stageOf(item);
  if (steps === 0) return map;
  const res = advanceStage(map, item.id, steps);
  return res.ok ? res.map : map;
}

export function costOf(bp: Blueprint): Cost {
  return TASKS[bp.kind].cost(bp);
}

export function labelOf(bp: Pick<Blueprint, 'kind' | 'type' | 'ground'>): string {
  if ((bp.kind === 'bouwen' || bp.kind === 'planten') && bp.type) return ITEMS[bp.type].name;
  if (bp.kind === 'grond') return bp.ground === 'water' ? 'Water' : 'Gras';
  if (bp.kind === 'kappen') return bp.type && isTree(bp.type) ? 'Boom kappen' : bp.type ? `${ITEMS[bp.type].name} weghalen` : 'Stronk weghalen';
  return TASKS[bp.kind].label;
}

/** Bouwfase bij zoveel werk: bouwplek, fundering tot 25%, skelet tot 75%, dak, af. */
export function stageForWork(type: ItemTypeId, done: number, work: number): number {
  const ready = ITEMS[type].ready ?? 0;
  if (work <= 0 || done >= work) return ready;
  if (done <= 0) return 0;
  const steps = ready - 1;
  if (steps <= 0) return 0;
  const frac = done / work;
  const bounds = steps === 3 ? [0.25, 0.75, 1] : Array.from({ length: steps }, (_, i) => (i + 1) / steps);
  return 1 + bounds.findIndex((b) => frac <= b);
}

/** Welke taak een tik op deze tegel wordt bij dit gereedschap. */
export type PlanTool =
  | { readonly kind: 'bouwen'; readonly type: ItemTypeId }
  /** Zonder soort: jonge eik en linde om en om. */
  | { readonly kind: 'planten'; readonly type?: ItemTypeId }
  | { readonly kind: 'kappen' }
  | { readonly kind: 'pad' }
  | { readonly kind: 'grond'; readonly ground: Ground }
  | { readonly kind: 'verkennen' };

/** Jonge bomen die je kunt planten; om en om, zodat een bosje gevarieerd wordt. */
export const PLANT_SOORTEN: readonly ItemTypeId[] = ['jonge_eik', 'jonge_linde'];

export function blueprintFor(tool: PlanTool, h: Hex, rotation: number, id: string, map: StadMap): Blueprint {
  const base = { id, q: h.q, r: h.r, rotation, done: 0 };
  switch (tool.kind) {
    case 'bouwen':
      return { ...base, kind: 'bouwen', type: tool.type };
    case 'planten':
      return { ...base, kind: 'planten', type: tool.type ?? PLANT_SOORTEN[Math.abs(h.q * 7 + h.r * 3) % PLANT_SOORTEN.length] };
    case 'kappen': {
      const what = clearable(map, h);
      return { ...base, kind: 'kappen', type: what && what !== 'stronk' ? what.type : undefined };
    }
    case 'pad':
      return { ...base, kind: 'pad' };
    case 'grond':
      return { ...base, kind: 'grond', ground: tool.ground };
    case 'verkennen':
      return { ...base, kind: 'verkennen' };
  }
}

/** De kaart zoals hij wordt als alle schaduwen af zijn (voor overlap en de voorvertoning). */
export function plannedMap(map: StadMap, queue: readonly Blueprint[]): StadMap {
  let m = map;
  for (const bp of queue) {
    if (bp.kind === 'bouwen' && !bp.site && bp.type) m = placed(m, bp.type, bp, 0) ?? m;
    else m = TASKS[bp.kind].finish(m, bp).map;
  }
  return m;
}

/** Waarom deze schaduw hier niet kan, gegeven de kaart zoals hij na de rij wordt. */
function blocked(planned: StadMap, queue: readonly Blueprint[], bp: Blueprint): string | null {
  const key = hexKey(at(bp));
  // op een tegel die eerst leeggemaakt wordt mag je daarna bouwen, planten of een pad leggen
  const here = queue.filter((b) => hexKey(at(b)) === key);
  if (here.some((b) => b.kind !== 'kappen') || (here.length && bp.kind === 'kappen')) return 'Hier staat al een schaduw.';
  return TASKS[bp.kind].check(planned, bp);
}

/** Hoe lang één ploeg over deze taak doet, in minuten rust. */
export function minutesOf(bp: Blueprint): number {
  return Math.ceil(Math.max(0, costOf(bp).work - bp.done) / BALANS.ploeg);
}

/** Minuten kort: 45 → "45m", 75 → "1u15". */
export function shortMinutes(m: number): string {
  if (m < 60) return `${m}m`;
  const rest = m % 60;
  return rest ? `${Math.floor(m / 60)}u${String(rest).padStart(2, '0')}` : `${m / 60}u`;
}

/** Een schaduw toevoegen; geeft een reden als het hier niet kan. */
export function addBlueprint(map: StadMap, queue: readonly Blueprint[], bp: Blueprint): { queue: Blueprint[] } | { reason: string } {
  const reason = blocked(plannedMap(map, queue), queue, bp);
  return reason ? { reason } : { queue: [...queue, bp] };
}

/** Alle tegels waar dit gereedschap nu een schaduw kan neerzetten (om zacht op te lichten). */
export function validSpots(map: StadMap, queue: readonly Blueprint[], tool: PlanTool, rotation = 0): Hex[] {
  const planned = plannedMap(map, queue);
  const cells = [...map.cells.keys()].map(parseHexKey);
  const candidates = tool.kind === 'verkennen' ? mistBorder(planned) : tool.kind === 'grond' ? [...cells, ...mistBorder(planned)] : cells;
  return candidates.filter((h) => !blocked(planned, queue, blueprintFor(tool, h, rotation, '?', map)));
}

/** De schaduw op deze tegel (of op de bouwplek die hij beslaat). */
export function blueprintAt(map: StadMap, queue: readonly Blueprint[], h: Hex): Blueprint | undefined {
  const key = hexKey(h);
  const site = itemAt(map, h);
  return queue.find((b) => hexKey(at(b)) === key || (b.site && site?.id === b.site));
}

/** Schaduw weghalen. Een begonnen bouwplek blijft staan en het hout komt niet terug. */
export function removeBlueprint(queue: readonly Blueprint[], id: string): Blueprint[] {
  return queue.filter((b) => b.id !== id);
}

/** Schaduw één plek naar voren in de rij. */
export function moveForward(queue: readonly Blueprint[], id: string): Blueprint[] {
  const i = queue.findIndex((b) => b.id === id);
  if (i <= 0) return [...queue];
  const next = [...queue];
  [next[i - 1], next[i]] = [next[i], next[i - 1]];
  return next;
}

// ---------------------------------------------------------------------------
// Bewoners

export function housingCapacity(item: Placed): number {
  if (!isReady(item)) return 0;
  if (item.type === 'lindenhuisje' && stageOf(item) === 6) return 3;
  return BALANS.bewonersPerHuis[item.type] ?? 0;
}

export function villagers(map: StadMap): number {
  let n = BALANS.startBewoners;
  for (const item of map.items.values()) n += housingCapacity(item);
  return n;
}

/** Waar het hout ligt: per vuur of stapel hoeveel erin past, op volgorde van vullen. */
export function storage(map: StadMap): { id: string; type: ItemTypeId; cap: number }[] {
  const out: { id: string; type: ItemTypeId; cap: number }[] = [];
  for (const item of map.items.values()) {
    const cap = BALANS.opslag[item.type];
    if (cap && isReady(item)) out.push({ id: item.id, type: item.type, cap });
  }
  // eerst het vuur, dan de stapels
  return out.sort((a, b) => (a.type === b.type ? a.id.localeCompare(b.id) : a.type === 'kampvuur' ? -1 : b.type === 'kampvuur' ? 1 : 0));
}

export function capacity(map: StadMap): number {
  return storage(map).reduce((s, x) => s + x.cap, 0);
}

/** Hoeveel hout in elk vuur en elke stapel ligt (de eerste vullen eerst). */
export function fill(map: StadMap, wood: number): Map<string, { wood: number; cap: number }> {
  const out = new Map<string, { wood: number; cap: number }>();
  let left = Math.floor(wood);
  for (const x of storage(map)) {
    const here = Math.min(x.cap, Math.max(0, left));
    out.set(x.id, { wood: here, cap: x.cap });
    left -= here;
  }
  return out;
}

/** Hout erbij, maar niet meer dan er past (wat er al te veel lag blijft liggen). */
function gain(map: StadMap, wood: number, extra: number): number {
  if (extra <= 0) return wood + extra;
  return Math.max(wood, Math.min(capacity(map), wood + extra));
}

export function crews(map: StadMap): number {
  return Math.max(1, Math.floor(villagers(map) / BALANS.ploeg));
}

// ---------------------------------------------------------------------------
// Uitvoeren

export type Done = { readonly bp: Blueprint; readonly minute: number };

export type WorkResult = {
  readonly map: StadMap;
  readonly wood: number;
  readonly queue: readonly Blueprint[];
  readonly completed: readonly Done[];
  /** Per ploeg de schaduw waaraan hij nu werkt, of null (rusten bij het vuur). */
  readonly assigned: readonly (string | null)[];
  /** Ploegminuten zonder taak (die spaarden energie, al meegeteld in energy). */
  readonly idle: number;
  /** Opgespaarde energie (werk) na afloop. */
  readonly energy: number;
  readonly cuts: readonly Cut[];
  readonly found: readonly Hex[];
};

/**
 * Werk `minutes` minuten (mag een kommagetal zijn) aan de rij. Ploegen pakken de bovenste
 * schaduw die ze kunnen doen; een bouwtaak begint pas als het hout er is, en betaalt dat
 * bij de start. Hout uit een kaptaak kan zo een huisje verderop in de rij betalen.
 * Opgespaarde `energy` maakt werk meteen af; een ploeg zonder taak spaart energie op (`bank`).
 */
export function work(map: StadMap, wood: number, queue: readonly Blueprint[], minutes: number, bank = true, energy = 0): WorkResult {
  let m = map;
  let w = wood;
  let e = energy;
  let q = [...queue];
  const completed: Done[] = [];
  const cuts: Cut[] = [];
  const found: Hex[] = [];
  let assigned: (string | null)[] = [];
  let idle = 0;
  let t = 0;
  while (t < minutes - 1e-9) {
    const step = Math.min(1, minutes - t);
    const n = crews(m);
    assigned = Array.from({ length: n }, (_, c) => assigned[c] ?? null);
    let again = false;
    for (let c = 0, free = false; c < n; again ? ((again = false), (free = true)) : ((free = false), c++)) {
      // free: deze ploeg maakte net iets af met energie; die energie gaat meteen door naar de volgende
      let bp = q.find((b) => b.id === assigned[c]);
      if (!bp || TASKS[bp.kind].check(m, bp)) {
        // eerste schaduw die vrij is en kan beginnen
        if (bp) q = q.filter((b) => b.id !== bp!.id); // onmogelijk geworden: vervalt
        bp = q.find((b) => !assigned.includes(b.id) && !TASKS[b.kind].check(m, b) && (b.site || w >= costOf(b).wood));
        assigned[c] = bp?.id ?? null;
        if (bp && bp.kind === 'bouwen' && !bp.site && bp.type) {
          const res = placeItem(m, bp.type, at(bp), bp.rotation, 0);
          if (res.ok) {
            const site = [...res.map.items.values()].find((i) => !m.items.has(i.id))!;
            m = res.map;
            w -= costOf(bp).wood;
            const started: Blueprint = { ...bp, site: site.id };
            q = q.map((b) => (b.id === started.id ? started : b));
            bp = started;
          }
        }
      }
      if (!bp) {
        if (free) continue;
        // geen taak die kan: rusten en energie sparen voor later
        idle += step;
        if (bank) e += BALANS.sparen * step;
        continue;
      }
      if (free && e <= 1e-9) continue;
      const cost = costOf(bp);
      let done = Math.min(cost.work, bp.done + (free ? 0 : BALANS.ploeg * step));
      // opgespaarde energie maakt de rest meteen af
      const boost = Math.min(e, cost.work - done);
      if (boost > 0) {
        done += boost;
        e -= boost;
      }
      const now: Blueprint = { ...bp, done };
      if (done >= cost.work - 1e-9) {
        const out = TASKS[bp.kind].finish(m, now);
        m = out.map;
        w = gain(m, w, out.wood ?? 0);
        if (out.cut) cuts.push(out.cut);
        if (out.found) found.push(...out.found);
        completed.push({ bp: now, minute: t + step });
        q = q.filter((b) => b.id !== bp!.id);
        assigned[c] = null;
        if (e > 1e-9) again = true;
      } else {
        q = q.map((b) => (b.id === now.id ? now : b));
        if (now.kind === 'bouwen' && now.site) {
          const item = m.items.get(now.site);
          if (item) m = toStage(m, item, stageForWork(item.type, done, cost.work));
        }
      }
    }
    t += step;
  }
  return { map: m, wood: w, queue: q, completed, assigned, idle, energy: e, cuts, found };
}

