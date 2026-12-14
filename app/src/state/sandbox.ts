import { applyFood, type FoodChange } from '../core/needs';
import { missingPiles, nextUpgrade } from './building';
import { FOOD_LIMIT, emptyFood, roomFor, storeFood } from '../core/fishing';
/**
 * Toestand van de bouwsandbox: kaart, gereedschap, ongedaan maken en meldingen.
 * Een pure reducer, zodat alles zonder weergave te testen is.
 */
import { ITEMS, ItemTypeId } from '../core/catalog';
import { TreeSite, isTree } from '../core/forest';
import { Hex, hexKey } from '../core/hex';
import {
  Placed,
  Result,
  advanceStage,
  connectorsOf,
  StadMap,
  WATER,
  cellAt,
  def,
  grass,
  itemAt,
  moveItem,
  placeItem,
  removePath,
  placePath,
  removeItem,
  removeTop,
  rotateItem,
  setTerrain,
} from '../core/map';
import { findRoute } from '../core/routes';
import { UNREACHABLE, reachable } from '../core/reach';
import { Job, TileChange, addJob, doomed, hasConnection, hasPath, workJob } from '../core/jobs';
import { dirTo, hexLine, linkDoors } from '../core/paths';
import { connects } from '../core/autotile';

/**
 * Pad verlengen naar `at`: de tegels ertussen in een rechte lijn. Tik je op een gebouw of brug,
 * dan stopt het pad ervoor (de deur sluit vanzelf aan). Geeft de tegels, of waarom het niet kan.
 */
export function pathPlan(map: StadMap, from: Hex, at: Hex): { jobs: Job[]; newTiles: number; done: boolean } | { reason: string } {
  if (hexKey(from) === hexKey(at)) return { jobs: [], newTiles: 0, done: true };
  const target = itemAt(map, at);
  // naar een gebouw: tot de tegel voor zijn deur (de anker-tegel), en alleen aan de deurkant
  const end = target ? target.anchor : at;
  const line = hexLine(from, end);
  const tiles = target ? line.slice(0, -1) : line;
  if (target) {
    const last = tiles[tiles.length - 1] ?? from;
    const d = dirTo(target.anchor, last);
    if (d === null || !connectorsOf(target).includes(d)) {
      return { reason: def(target).walk === 'nee' ? 'Hier kun je geen pad op aansluiten.' : 'De deur zit aan een andere kant. Leg het pad ernaartoe.' };
    }
  }
  const jobs: Job[] = [];
  let newTiles = 0;
  let prev = from;
  for (const h of tiles) {
    const cell = cellAt(map, h);
    if (!cell) return { reason: 'Hier is geen grond.' };
    if (cell.terrain.kind !== 'gras') return { reason: 'Een pad kan niet over water. Bouw eerst een brug.' };
    if (itemAt(map, h)) return { reason: 'Er staat iets in de weg. Tik een tegel ervoor aan.' };
    if (map.jobs?.some(j => j.kind === 'tegel' && hexKey(j.at) === hexKey(h))) {
      return { reason: 'Wacht tot de bewoners deze tegel hebben aangepast.' };
    }
    if (!hasPath(map, h)) newTiles++;
    if (!hasConnection(map, prev, h)) jobs.push({ kind: 'pad', at: h, from: prev });
    prev = h;
  }
  if (target && !hasConnection(map, prev, target.anchor)) {
    jobs.push({ kind: 'pad', at: prev, to: target.anchor });
  }
  // Bij overlap kan het laatste stuk al klaar zijn. Dan komt er geen klus
  // meer op de eindtegel die de tijdelijke selectie kan opruimen.
  const endsHere = jobs.some(j => hexKey(j.at) === hexKey(at));
  return { jobs, newTiles, done: !!target || !endsHere };
}

export type Tool =
  | { readonly kind: 'kijk' }
  | { readonly kind: 'gras' }
  | { readonly kind: 'water' }
  | { readonly kind: 'pad' }
  | { readonly kind: 'gum' }
  | { readonly kind: 'draai' }
  | { readonly kind: 'route' }
  | { readonly kind: 'item'; readonly type: ItemTypeId }
  /** Een bestaand item oppakken en ergens anders neerzetten. */
  | { readonly kind: 'verplaats'; readonly id: string; readonly type: ItemTypeId }
  /** Spel: een pad tik voor tik verlengen vanaf `from` (core/paths.ts). */
  | { readonly kind: 'padleg'; readonly from: Hex }
  /** Spel: tik de buurtegel aan waarvan de verbinding met `at` weg moet. */
  | { readonly kind: 'knip'; readonly at: Hex };

export type { TileChange } from '../core/jobs';

/** Gereedschap waarmee je een (spook)item over de kaart sleept. */
export function isPlacing(tool: Tool): tool is Extract<Tool, { type: ItemTypeId }> {
  return tool.kind === 'item' || tool.kind === 'verplaats';
}

/** Gereedschap dat je over de kaart kunt slepen om te schilderen. */
export function isBrush(tool: Tool): boolean {
  return tool.kind === 'gras' || tool.kind === 'water' || tool.kind === 'pad' || tool.kind === 'gum';
}

export type Message = { readonly text: string; readonly kind: 'fout' | 'info'; readonly id: number };

export type SandboxState = {
  readonly planting?: TreeSite;
  readonly construction?: Placed;
  /** Bouwlab: na het afspelen blijft het voltooide model staan. */
  readonly buildReady?: boolean;
  /** Spel: alleen tegels waar de bewoners bij kunnen (core/reach.ts). */
  readonly bounded?: boolean;
  readonly map: StadMap;
  readonly past: readonly StadMap[];
  readonly future: readonly StadMap[];
  readonly tool: Tool;
  /** Draaiing voor het volgende item dat je neerzet. */
  readonly placeRotation: number;
  /** Loopt er een penseelstreek, en is die al in de geschiedenis gezet? */
  readonly stroke: 'geen' | 'open' | 'vastgelegd';
  readonly strokeError: boolean;
  readonly message: Message | null;
  readonly routeFrom: Hex | null;
  readonly route: readonly Hex[] | null;
  /** Het item dat je net neerzette of aantikte: dat kun je meteen draaien of weghalen. */
  readonly selected: string | null;
  /** Een aangetikte tegel zonder item: pad weghalen, afgraven of dempen. */
  readonly tile?: Hex | null;
};

export type Action =
  | { type: 'meal'; changes: FoodChange[] }
  | { type: 'growGrain'; id: string; stage: number }
  | { type: 'deliverBread'; id: string; stall: string; quiet?: boolean }
  | { type: 'deliverGrain'; id: string; stall: string; quiet?: boolean }
  /** Vangst afleveren; `quiet` zonder melding (vanzelf vissen), `cap` niet boven zoveel vis. */
  | { type: 'shareBread'; id: string }
  | { type: 'catchFish'; id: string; amount?: 1 | 2; quiet?: boolean; cap?: number }
  | { type: 'plantingDone' }
  /** Bewoners bouwen een fase verder (geen stap in ongedaan maken). */
  | { type: 'buildStep'; id: string }
  | { type: 'tool'; tool: Tool }
  | { type: 'rotatePlacement'; steps?: number }
  | { type: 'rotateSelected'; steps: number }
  | { type: 'upgrade'; id: string; target: string }
  | { type: 'stageSelected'; steps: number }
  /** Voortgang uit het rusten: geen stap in ongedaan maken, en oude stappen vervallen. */
  | { type: 'progressMap'; map: StadMap }
  | { type: 'removeSelected' }
  /** Het geselecteerde item oppakken om te verplaatsen. */
  | { type: 'startMove' }
  /** De aangetikte tegel veranderen. */
  | { type: 'changeTile'; change: TileChange }
  /** Spel: niet meteen, maar als klus voor de bewoners (core/jobs.ts). */
  | { type: 'queueRemove' }
  | { type: 'queueTile'; change: TileChange }
  /** De bewoners werken een stap aan de klus op deze tegel (geen stap in ongedaan maken). */
  | { type: 'workJob'; at: Hex; finish?: boolean }
  /** Vanaf de aangetikte tegel een pad aanleggen (een nieuw stuk wordt een klus). */
  | { type: 'startPath' }
  /** Een verbinding van de aangetikte padtegel doorknippen. */
  | { type: 'startCut' }
  /** Spel: na het neerzetten terug naar rondkijken (het nieuwe item blijft geselecteerd). */
  | { type: 'endPlacing' }
  | { type: 'deselect' }
  | { type: 'strokeStart' }
  | { type: 'apply'; at: Hex }
  | { type: 'strokeEnd' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'replaceMap'; map: StadMap; note?: string }
  | { type: 'message'; text: string; kind?: Message['kind'] }
  | { type: 'dismissMessage' };

export const HISTORY_LIMIT = 200;

export function initialState(map: StadMap, buildReady = false): SandboxState {
  return {
    map,
    buildReady,
    past: [],
    future: [],
    tool: { kind: 'kijk' },
    placeRotation: 0,
    stroke: 'geen',
    strokeError: false,
    message: null,
    routeFrom: null,
    route: null,
    selected: null,
  };
}

let messageCounter = 0;
function message(text: string, kind: Message['kind'] = 'fout'): Message {
  messageCounter += 1;
  return { text, kind, id: messageCounter };
}

/** Pas het gereedschap toe op één hex. */
export function applyTool(map: StadMap, tool: Tool, at: Hex, rotation: number, ready = false): Result {
  switch (tool.kind) {
    case 'gras': {
      const cell = cellAt(map, at);
      if (cell?.terrain.kind === 'gras') return { ok: true, map, changed: false };
      return setTerrain(map, at, grass(at));
    }
    case 'water':
      return setTerrain(map, at, WATER);
    case 'pad': {
      let base = map;
      if (!cellAt(map, at)) {
        const res = setTerrain(map, at, grass(at));
        if (!res.ok) return res;
        base = res.map;
      }
      const res = placePath(base, at);
      return res.ok ? { ...res, changed: res.changed || base !== map } : res;
    }
    case 'gum':
      return removeTop(map, at);
    case 'item':
      return placeItem(map, tool.type, at, rotation, ready ? undefined : 0);
    case 'verplaats':
      return moveItem(map, tool.id, at, rotation);
    case 'draai': {
      const item = itemAt(map, at);
      if (!item) return { ok: false, reason: 'Hier staat niets om te draaien.' };
      return rotateItem(map, item.id);
    }
    default:
      return { ok: true, map, changed: false };
  }
}

function commit(state: SandboxState, next: StadMap): SandboxState {
  const recordNow = state.stroke !== 'vastgelegd';
  return {
    ...state,
    planting: undefined,
    map: next,
    past: recordNow ? [...state.past, state.map].slice(-HISTORY_LIMIT) : state.past,
    future: [],
    stroke: state.stroke === 'geen' ? 'geen' : 'vastgelegd',
    route: null,
  };
}

function routeTap(state: SandboxState, at: Hex): SandboxState {
  const item = itemAt(state.map, at);
  const walkable = (item && def(item).walk !== 'nee') || cellAt(state.map, at)?.path;
  if (!walkable) {
    return { ...state, message: message('Tik op een gebouw, pad of brug.', 'info') };
  }
  const point = item && def(item).walk === 'bestemming' ? item.anchor : at;
  if (!state.routeFrom || state.route) {
    return { ...state, routeFrom: point, route: null, message: message('Kies nu waar je heen wilt.', 'info') };
  }
  const route = findRoute(state.map, state.routeFrom, point);
  if (!route) {
    return { ...state, routeFrom: null, route: null, message: message('Hier is geen wandelroute naartoe.') };
  }
  return {
    ...state,
    route,
    message: message(`Wandelroute van ${route.length - 1} stappen.`, 'info'),
  };
}

/** Selectie loslaten als het item er (na ongedaan maken) niet meer is. */
function keepSelection(state: SandboxState): SandboxState {
  return state.selected && !state.map.items.has(state.selected) ? { ...state, selected: null } : state;
}

/** Rondkijken en items: tikken op een item selecteert het; ergens anders tikken laat los. */
function selectTap(state: SandboxState, at: Hex): SandboxState | null {
  const item = itemAt(state.map, at);
  if (state.tool.kind === 'kijk') {
    if (item) return { ...state, selected: item.id, tile: null };
    if (state.bounded && !reachable(state.map, at)) return { ...state, selected: null, tile: null, message: message(UNREACHABLE) };
    // lege tegel: nog eens tikken laat los
    if (state.bounded && cellAt(state.map, at)?.terrain.kind === 'water') {
      return { ...state, selected: null, tile: null };
    }
    const again = state.tile && hexKey(state.tile) === hexKey(at);
    return { ...state, selected: null, tile: !again && cellAt(state.map, at) ? at : null };
  }
  if (state.tool.kind === 'item' && item) return { ...state, selected: item.id, message: null };
  return null;
}

function cancelPath(tool: Tool) {
  return { tile: null, tool: tool.kind === 'padleg' || tool.kind === 'knip' ? { kind: 'kijk' } as const : tool };
}

export function reducer(state: SandboxState, action: Action): SandboxState {
  switch (action.type) {
    case 'meal': {
      const update = (map: StadMap) => applyFood(map, action.changes);
      return { ...state, map: update(state.map), past: state.past.map(update), future: state.future.map(update) };
    }
    case 'deliverBread': {
      if (state.map.items.get(action.id)?.type !== 'molen') return state;
      const stall = state.map.items.get(action.stall);
      if (stall?.type !== 'voedsel' || !stall.food || !roomFor(stall.food, 'brood') || stall.food.graan < 2) return state;
      const update = (map: StadMap) => {
        const food = map.items.get(action.stall)?.food;
        if (!food || !roomFor(food, 'brood') || food.graan < 2) return map;
        return storeFood(map, action.stall, { ...food, graan: food.graan - 2, brood: food.brood + 2 });
      };
      return { ...state, map: update(state.map), past: state.past.map(update), future: state.future.map(update),
        message: action.quiet ? state.message : message('Twee verse broden afgeleverd bij de voedselopslag.', 'info') };
    }
    case 'growGrain':
    case 'deliverGrain': {
      const field = state.map.items.get(action.id);
      if (field?.type !== 'graanakker') return state;
      const stall = action.type === 'deliverGrain' ? state.map.items.get(action.stall) : undefined;
      if (action.type === 'deliverGrain' && (stall?.type !== 'voedsel' || !roomFor(stall.food, 'graan') || field.stage !== 3)) return state;
      const stage = action.type === 'growGrain' ? action.stage : 0;
      if (!stall && (stage !== (field.stage ?? 0) + 1 || stage > 3)) return state;
      const update = (map: StadMap) => {
        const old = map.items.get(field.id);
        if (old?.type !== 'graanakker') return map;
        const items = new Map(map.items).set(field.id, { ...old, stage });
        const shop = stall && items.get(stall.id);
        if (shop?.type === 'voedsel') {
          const food = shop.food ?? emptyFood;
          items.set(shop.id, { ...shop, food: { ...food, graan: food.graan + 2 } });
        }
        return { ...map, items };
      };
      return { ...state, map: update(state.map), past: state.past.map(update), future: state.future.map(update),
        message: stall && action.type === 'deliverGrain' && !action.quiet ? message('Twee schoven graan afgeleverd bij de voedselopslag.', 'info') : state.message };
    }
    case 'shareBread': {
      const share = (map: StadMap) => {
        const food = map.items.get(action.id)?.food;
        return food && food.brood >= 2 ? storeFood(map, action.id, { ...food, brood: food.brood - 2 }) : map;
      };
      return { ...state, map: share(state.map), past: state.past.map(share), future: state.future.map(share) };
    }
    case 'catchFish': {
      const stall = state.map.items.get(action.id);
      if (stall?.type !== 'voedsel') return state;
      const stock = stall.food ?? emptyFood;
      const cap = Math.min(FOOD_LIMIT.vis, action.cap ?? FOOD_LIMIT.vis);
      if (stock.vis >= cap) return state;
      const food = { ...stock, vis: Math.min(cap, stock.vis + (action.amount ?? 2)) };
      // Bouwgeschiedenis behoudt de vangst, zonder een extra betaalde bouwstap.
      const update = (map: StadMap) => map.items.get(action.id)?.anchor === stall.anchor
        ? storeFood(map, action.id, food) : map;
      return { ...state, map: update(state.map), past: state.past.map(update), future: state.future.map(update),
        message: action.quiet ? state.message : message(food.vis - stock.vis === 1 ? 'Eén vis afgeleverd.' : 'Twee vissen afgeleverd bij de voedselopslag.', 'info') };
    }
    case 'plantingDone':
      return { ...state, planting: undefined };
    case 'buildStep': {
      const res = advanceStage(state.map, action.id, 1);
      return res.ok && res.changed ? { ...state, map: res.map } : state;
    }
    case 'tool':
      return { ...state, tool: action.tool, routeFrom: null, route: null, message: null, selected: null, tile: null };
    case 'startMove': {
      const item = state.selected ? state.map.items.get(state.selected) : undefined;
      if (!item) return state;
      if (doomed(state.map, item.id)) return { ...state, message: message('Dit wordt al weggehaald.', 'info') };
      if (state.bounded && !reachable(state.map, item.anchor)) return { ...state, message: message(UNREACHABLE) };
      return {
        ...state,
        tool: { kind: 'verplaats', id: item.id, type: item.type },
        placeRotation: item.rotation,
        selected: null,
        tile: null,
        message: message('Sleep naar een nieuwe plek en laat los.', 'info'),
      };
    }
    case 'changeTile': {
      const at = state.tile;
      const cell = at && cellAt(state.map, at);
      if (!at || !cell) return state;
      const res =
        action.change === 'pad' ? removePath(state.map, at)
          : setTerrain(state.map, at, action.change === 'water' ? WATER : grass(at));
      if (!res.ok) return { ...state, message: message(res.reason) };
      if (!res.changed) return state;
      return commit({ ...state, stroke: 'geen' }, res.map);
    }
    case 'upgrade': {
      const item = state.map.items.get(action.id);
      if (!item || state.selected !== item.id || doomed(state.map, item.id)) return state;
      const next = nextUpgrade(item);
      if (!next || next.type !== action.target) return state;
      const missing = missingPiles(state.map, item.type);
      if (missing.length) {
        const names = missing.map(type => ITEMS[type].name.toLowerCase()).join(' en een ');
        return { ...state, message: message('Bouw eerst een ' + names + '.', 'info') };
      }
      const items = new Map(state.map.items);
      items.set(item.id, { ...item, type: next.type, stage: next.stage });
      return { ...commit({ ...state, stroke: 'geen' }, { ...state.map, items }), construction: items.get(item.id) };
    }
    case 'rotateSelected':
    case 'stageSelected':
    case 'removeSelected': {
      if (!state.selected) return state;
      const res =
        action.type === 'rotateSelected'
          ? rotateItem(state.map, state.selected, action.steps)
          : action.type === 'stageSelected'
            ? advanceStage(state.map, state.selected, action.steps)
            : removeItem(state.map, state.selected);
      if (!res.ok) return { ...state, message: message(res.reason) };
      if (!res.changed) return state;
      const next = commit({ ...state, stroke: 'geen' }, res.map);
      return action.type === 'removeSelected' ? { ...next, selected: null } : next;
    }
    case 'queueRemove':
    case 'queueTile': {
      const item = action.type === 'queueRemove' && state.selected ? state.map.items.get(state.selected) : undefined;
      const at = action.type === 'queueRemove' ? item?.anchor : state.tile;
      if (!at) return state;
      if (state.bounded && !reachable(state.map, at)) return { ...state, message: message(UNREACHABLE) };
      if (action.type === 'queueTile' && action.change === 'gras' && cellAt(state.map, at)?.terrain.kind === 'water') {
        return { ...state, message: message('Water blijft water. Bouw een brug om over te steken.') };
      }
      const res = addJob(state.map, action.type === 'queueRemove' ? { kind: 'weg', at } : { kind: 'tegel', at, change: action.change });
      if (!res.ok) return { ...state, message: message(res.reason) };
      if (!res.changed) return state;
      return { ...commit({ ...state, stroke: 'geen' }, res.map), selected: null, tile: null };
    }
    case 'workJob': {
      const res = workJob(state.map, action.at, action.finish);
      if (!res.ok || !res.changed) return state;
      const finished = state.tile && hexKey(state.tile) === hexKey(action.at)
        && !res.map.jobs?.some(j => j.kind === 'pad' && hexKey(j.at) === hexKey(action.at));
      return keepSelection({ ...state, map: res.map, tile: finished ? null : state.tile });
    }
    case 'startPath': {
      const at = state.tile;
      const cell = at && cellAt(state.map, at);
      if (!at || !cell) return state;
      const base = { ...state, tool: { kind: 'padleg', from: at } as Tool, tile: null, selected: null,
        message: null };
      if (cell.terrain.kind !== 'gras' || itemAt(state.map, at) ||
          state.map.jobs?.some(j => j.kind === 'tegel' && hexKey(j.at) === hexKey(at))) {
        return { ...state, tile: null, message: message('Hier kun je nu geen pad beginnen.') };
      }
      if (hasPath(state.map, at)) return base;
      const res = addJob(state.map, { kind: 'pad', at });
      if (!res.ok) return { ...state, message: message(res.reason) };
      if (!res.changed) return base;
      return { ...commit({ ...base, stroke: 'geen' }, res.map), tool: base.tool, message: base.message };
    }
    case 'endPlacing':
      return state.tool.kind === 'item' ? { ...state, tool: { kind: 'kijk' } } : state;
    case 'startCut': {
      const at = state.tile;
      if (!at || !cellAt(state.map, at)?.path) return state;
      return { ...state, tool: { kind: 'knip', at }, tile: null, message: null };
    }
    case 'progressMap':
      if (action.map === state.map) return state;
      // ongedaan maken zou verdiende voortgang terugdraaien: de geschiedenis begint hier opnieuw
      return { ...state, ...cancelPath(state.tool), planting: undefined, map: action.map, past: [], future: [], route: null };
    case 'deselect':
      return state.selected || state.tile ? { ...state, selected: null, tile: null } : state;
    case 'rotatePlacement':
      return { ...state, placeRotation: (((state.placeRotation + (action.steps ?? 1)) % 6) + 6) % 6 };
    case 'strokeStart':
      return { ...state, stroke: 'open', strokeError: false };
    case 'strokeEnd':
      return { ...state, stroke: 'geen', strokeError: false };
    case 'apply': {
      if (state.tool.kind === 'padleg') {
        const from = state.tool.from;
        const plan = pathPlan(state.map, from, action.at);
        if ('reason' in plan) return { ...state, message: message(plan.reason) };
        let map = state.map;
        for (const job of plan.jobs) {
          const res = addJob(map, job);
          if (!res.ok) return { ...state, message: message(res.reason) };
          map = res.map;
        }
        const next = map === state.map ? state : commit({ ...state, stroke: 'geen' }, map);
        // één stuk per tik: daarna rondkijken, met de eindtegel aangetikt om verder te gaan
        return { ...next, tool: { kind: 'kijk' }, message: null, selected: null, tile: plan.done ? null : action.at };
      }
      if (state.tool.kind === 'knip') {
        const from = state.tool.at;
        if (dirTo(from, action.at) === null) return { ...state, message: message('Tik een tegel direct ernaast aan.') };
        const d = dirTo(from, action.at)!;
        if (!connects(state.map, from, d)) return { ...state, tool: { kind: 'kijk' }, message: message('Die tegels zijn niet verbonden.', 'info') };
        // de bewoners knippen hem door (core/jobs.ts); tot dan kleurt de verbinding rood
        const res = addJob(state.map, { kind: 'knip', at: from, to: action.at });
        if (!res.ok || !res.changed) return { ...state, tool: { kind: 'kijk' } };
        return { ...commit({ ...state, stroke: 'geen' }, res.map), tool: { kind: 'kijk' }, message: null };
      }
      const tapped = selectTap(state, action.at);
      if (tapped) return tapped;
      if (state.tool.kind === 'route') return routeTap(state, action.at);
      if (state.bounded && (state.tool.kind === 'item' || state.tool.kind === 'verplaats') && !reachable(state.map, action.at)) {
        return { ...state, message: message(UNREACHABLE) };
      }
      const applied = applyTool(state.map, state.tool, action.at, state.placeRotation, state.buildReady);
      const placedId = state.tool.kind === 'verplaats' ? state.tool.id : state.tool.kind === 'item' ? `i${state.map.nextId}` : null;
      const placed = applied.ok && applied.changed && placedId ? applied.map.items.get(placedId) : undefined;
      const res = placed && applied.ok ? { ...applied, map: linkDoors(applied.map, placed) } : applied;
      if (!res.ok) {
        // tijdens een penseelstreek alleen de eerste fout melden
        if (state.stroke !== 'geen' && state.strokeError) return state;
        return { ...state, strokeError: true, message: message(res.reason) };
      }
      // verplaatsen: op dezelfde plek loslaten stopt zonder iets te veranderen
      if (state.tool.kind === 'verplaats') {
        const done = { ...state, tool: { kind: 'kijk' } as Tool, selected: state.tool.id, message: null };
        return res.changed ? { ...commit(done, res.map), selected: state.tool.id } : done;
      }
      if (!res.changed) return state;
      const committed = commit(state, res.map);
      // een net neergezet item is meteen geselecteerd, zodat je het kunt bijdraaien
      if (state.tool.kind === 'item') {
        const selected = `i${state.map.nextId}`;
        const item = res.map.items.get(selected);
        const planting = item && isTree(item.type)
          ? { type: item.type, anchor: item.anchor, rotation: item.rotation } : undefined;
        return { ...committed, selected, planting, construction: planting ? undefined : item };
      }
      return { ...committed, selected: null };
    }
    case 'undo': {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return keepSelection({
        ...state,
        planting: undefined,
        ...cancelPath(state.tool),
        map: prev,
        past: state.past.slice(0, -1),
        future: [state.map, ...state.future],
        route: null,
      });
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return keepSelection({ ...state, planting: undefined, ...cancelPath(state.tool), map: next, past: [...state.past, state.map], future: rest, route: null });
    }
    case 'replaceMap':
      return {
        ...state,
        planting: undefined,
        ...cancelPath(state.tool),
        map: action.map,
        past: [...state.past, state.map].slice(-HISTORY_LIMIT),
        future: [],
        route: null,
        routeFrom: null,
        selected: null,
        message: action.note ? message(action.note, 'info') : state.message,
      };
    case 'message':
      return { ...state, message: message(action.text, action.kind) };
    case 'dismissMessage':
      return { ...state, message: null };
  }
}

export function toolLabel(tool: Tool): string {
  switch (tool.kind) {
    case 'kijk':
      return 'Rondkijken';
    case 'gras':
      return 'Gras';
    case 'water':
      return 'Water';
    case 'pad':
      return 'Zandpad';
    case 'gum':
      return 'Verwijderen';
    case 'draai':
      return 'Draaien';
    case 'route':
      return 'Wandelroute';
    case 'verplaats':
      return 'Verplaatsen';
    case 'padleg':
      return 'Pad aanleggen';
    case 'knip':
      return 'Knippen';
    case 'item':
      return ITEMS[tool.type].name;
  }
}

export const routeKeys = (route: readonly Hex[] | null) => new Set((route ?? []).map(hexKey));
