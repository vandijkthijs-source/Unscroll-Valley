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
import { Hex, hex, hexKey } from './hex';
import { Placed, StadMap, advanceStage, checkItemPlacement, grass, itemAt, isReady, placeItem, removeItem, setTerrain, stageOf } from './map';

// ---------------------------------------------------------------------------
// Balans: alle getallen op één plek

export const BALANS = {
  /** Bewoners in een ploeg; elke ploeg doet één taak tegelijk. */
  ploeg: 2,
  /** Bewoners waarmee je begint, en wat een af huis erbij geeft. */
  startBewoners: 2,
  bewonersPerHuis: { lindenhuisje: 2 } as Partial<Record<ItemTypeId, number>>,
  /** Werk (bewonerminuten) en hout per bouwwerk. */
  bouwen: {
    lindenhuisje: { work: 30, wood: 15 },
    brug: { work: 60, wood: 40 },
    houtstapel: { work: 4, wood: 0 },
  } as Partial<Record<ItemTypeId, { work: number; wood: number }>>,
  kappen: { work: 10, wood: 0, oogst: 5 },
  planten: { work: 10, wood: 0 },
  verkennen: { work: 15, wood: 0 },
  /** Een ploeg zonder taak sprokkelt: zoveel hout per ploegminuut. */
  sprokkelen: 1,
} as const;

// ---------------------------------------------------------------------------
// Schaduwen

export type TaskKind = 'bouwen' | 'planten' | 'kappen' | 'verkennen';

export type Blueprint = {
  readonly id: string;
  readonly kind: TaskKind;
  /** Bouwen: het gebouw. Planten en kappen: de boomsoort. Verkennen: geen. */
  readonly type?: ItemTypeId;
  readonly q: number;
  readonly r: number;
  readonly rotation: number;
  /** Werk dat er al in zit. */
  readonly done: number;
  /** Bouwen: de bouwplek staat op de kaart (en het hout is betaald). */
  readonly site?: string;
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
    cost: (bp) => (bp.type && BALANS.bouwen[bp.type]) || { work: 20, wood: 0 },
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
    label: 'Boom planten',
    glyph: '🌱',
    cost: () => BALANS.planten,
    check: (map, bp) => (bp.type ? checkItemPlacement(map, bp.type, at(bp), bp.rotation) : 'Geen boom gekozen.'),
    finish: (map, bp) => ({ map: (bp.type && placed(map, bp.type, bp)) || map }),
  },
  kappen: {
    label: 'Boom kappen',
    glyph: '🪓',
    cost: () => BALANS.kappen,
    check: (map, bp) => (treeAt(map, at(bp)) ? null : 'Hier staat geen boom.'),
    finish: (map, bp) => {
      const tree = treeAt(map, at(bp));
      if (!tree) return { map };
      const res = removeItem(map, tree.id);
      if (!res.ok) return { map };
      const cells = new Map(res.map.cells);
      const key = hexKey(tree.anchor);
      cells.set(key, { ...cells.get(key)!, stump: { type: tree.type as Cut['type'], rotation: tree.rotation } });
      return {
        map: { ...res.map, cells },
        wood: BALANS.kappen.oogst,
        cut: { type: tree.type as Cut['type'], anchor: tree.anchor, rotation: tree.rotation },
      };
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

function treeAt(map: StadMap, h: Hex): Placed | undefined {
  const item = itemAt(map, h);
  return item && isTree(item.type) ? item : undefined;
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

export function labelOf(bp: Pick<Blueprint, 'kind' | 'type'>): string {
  if (bp.kind === 'bouwen' && bp.type) return ITEMS[bp.type].name;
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
export type PlanTool = { readonly kind: 'bouwen'; readonly type: ItemTypeId } | { readonly kind: 'planten' } | { readonly kind: 'kappen' } | { readonly kind: 'verkennen' };

/** Jonge bomen die je kunt planten; om en om, zodat een bosje gevarieerd wordt. */
export const PLANT_SOORTEN: readonly ItemTypeId[] = ['jonge_eik', 'jonge_linde'];

export function blueprintFor(tool: PlanTool, h: Hex, rotation: number, id: string, map: StadMap): Blueprint {
  const base = { id, q: h.q, r: h.r, rotation, done: 0 };
  switch (tool.kind) {
    case 'bouwen':
      return { ...base, kind: 'bouwen', type: tool.type };
    case 'planten':
      return { ...base, kind: 'planten', type: PLANT_SOORTEN[Math.abs(h.q * 7 + h.r * 3) % PLANT_SOORTEN.length] };
    case 'kappen':
      return { ...base, kind: 'kappen', type: treeAt(map, h)?.type };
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

/** Een schaduw toevoegen; geeft een reden als het hier niet kan. */
export function addBlueprint(map: StadMap, queue: readonly Blueprint[], bp: Blueprint): { queue: Blueprint[] } | { reason: string } {
  const key = hexKey(at(bp));
  // op een boom die gekapt wordt mag je daarna bouwen of opnieuw planten
  const here = queue.filter((b) => hexKey(at(b)) === key);
  if (here.some((b) => b.kind !== 'kappen') || (here.length && bp.kind === 'kappen')) return { reason: 'Hier staat al een schaduw.' };
  if (bp.kind === 'kappen' && !bp.type) return { reason: 'Tik op een boom om te kappen.' };
  const reason = TASKS[bp.kind].check(plannedMap(map, queue), bp);
  return reason ? { reason } : { queue: [...queue, bp] };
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

export function villagers(map: StadMap): number {
  let n = BALANS.startBewoners;
  for (const item of map.items.values()) if (isReady(item)) n += BALANS.bewonersPerHuis[item.type] ?? 0;
  return n;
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
  /** Per ploeg de schaduw waaraan hij nu werkt, of null (sprokkelen bij het vuur). */
  readonly assigned: readonly (string | null)[];
  /** Ploegminuten zonder taak (die sprokkelden hout, al meegeteld in wood). */
  readonly idle: number;
  readonly cuts: readonly Cut[];
  readonly found: readonly Hex[];
};

/**
 * Werk `minutes` minuten (mag een kommagetal zijn) aan de rij. Ploegen pakken de bovenste
 * schaduw die ze kunnen doen; een bouwtaak begint pas als het hout er is, en betaalt dat
 * bij de start. Hout uit een kaptaak kan zo een huisje verderop in de rij betalen.
 */
export function work(map: StadMap, wood: number, queue: readonly Blueprint[], minutes: number, sprokkel = true): WorkResult {
  let m = map;
  let w = wood;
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
    for (let c = 0; c < n; c++) {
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
        // geen taak die kan: sprokkelen, zodat een bouwtaak verderop toch hout krijgt
        idle += step;
        if (sprokkel) w += BALANS.sprokkelen * step;
        continue;
      }
      const cost = costOf(bp);
      const done = Math.min(cost.work, bp.done + BALANS.ploeg * step);
      const now: Blueprint = { ...bp, done };
      if (done >= cost.work - 1e-9) {
        const out = TASKS[bp.kind].finish(m, now);
        m = out.map;
        w += out.wood ?? 0;
        if (out.cut) cuts.push(out.cut);
        if (out.found) found.push(...out.found);
        completed.push({ bp: now, minute: t + step });
        q = q.filter((b) => b.id !== bp!.id);
        assigned[c] = null;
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
  return { map: m, wood: w, queue: q, completed, assigned, idle, cuts, found };
}

