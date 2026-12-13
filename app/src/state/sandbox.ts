/**
 * Toestand van de bouwsandbox: kaart, gereedschap, ongedaan maken en meldingen.
 * Een pure reducer, zodat alles zonder weergave te testen is.
 */
import { ITEMS, ItemTypeId } from '../core/catalog';
import { TreeSite, isTree } from '../core/forest';
import { Hex, hexKey } from '../core/hex';
import {
  Result,
  advanceStage,
  StadMap,
  WATER,
  cellAt,
  def,
  grass,
  itemAt,
  placeItem,
  placePath,
  removeItem,
  removeTop,
  rotateItem,
  setTerrain,
} from '../core/map';
import { findRoute } from '../core/routes';

export type Tool =
  | { readonly kind: 'kijk' }
  | { readonly kind: 'gras' }
  | { readonly kind: 'water' }
  | { readonly kind: 'pad' }
  | { readonly kind: 'gum' }
  | { readonly kind: 'draai' }
  | { readonly kind: 'route' }
  | { readonly kind: 'item'; readonly type: ItemTypeId };

/** Gereedschap dat je over de kaart kunt slepen om te schilderen. */
export function isBrush(tool: Tool): boolean {
  return tool.kind === 'gras' || tool.kind === 'water' || tool.kind === 'pad' || tool.kind === 'gum';
}

export type Message = { readonly text: string; readonly kind: 'fout' | 'info'; readonly id: number };

export type SandboxState = {
  readonly planting?: TreeSite;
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
};

export type Action =
  | { type: 'plantingDone' }
  | { type: 'tool'; tool: Tool }
  | { type: 'rotatePlacement'; steps?: number }
  | { type: 'rotateSelected'; steps: number }
  | { type: 'stageSelected'; steps: number }
  /** Voortgang uit het rusten: geen stap in ongedaan maken, en oude stappen vervallen. */
  | { type: 'progressMap'; map: StadMap }
  | { type: 'removeSelected' }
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

export function initialState(map: StadMap): SandboxState {
  return {
    map,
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
export function applyTool(map: StadMap, tool: Tool, at: Hex, rotation: number): Result {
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
      // nieuw geplaatst: bij items met bouwfases begint het als bouwplek
      return placeItem(map, tool.type, at, rotation, 0);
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
  if (state.tool.kind === 'kijk') return { ...state, selected: item?.id ?? null };
  if (state.tool.kind === 'item' && item) return { ...state, selected: item.id, message: null };
  return null;
}

export function reducer(state: SandboxState, action: Action): SandboxState {
  switch (action.type) {
    case 'plantingDone':
      return { ...state, planting: undefined };
    case 'tool':
      return { ...state, tool: action.tool, routeFrom: null, route: null, message: null, selected: null };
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
    case 'progressMap':
      if (action.map === state.map) return state;
      // ongedaan maken zou verdiende voortgang terugdraaien: de geschiedenis begint hier opnieuw
      return { ...state, planting: undefined, map: action.map, past: [], future: [], route: null };
    case 'deselect':
      return state.selected ? { ...state, selected: null } : state;
    case 'rotatePlacement':
      return { ...state, placeRotation: (((state.placeRotation + (action.steps ?? 1)) % 6) + 6) % 6 };
    case 'strokeStart':
      return { ...state, stroke: 'open', strokeError: false };
    case 'strokeEnd':
      return { ...state, stroke: 'geen', strokeError: false };
    case 'apply': {
      const tapped = selectTap(state, action.at);
      if (tapped) return tapped;
      if (state.tool.kind === 'route') return routeTap(state, action.at);
      const res = applyTool(state.map, state.tool, action.at, state.placeRotation);
      if (!res.ok) {
        // tijdens een penseelstreek alleen de eerste fout melden
        if (state.stroke !== 'geen' && state.strokeError) return state;
        return { ...state, strokeError: true, message: message(res.reason) };
      }
      if (!res.changed) return state;
      const committed = commit(state, res.map);
      // een net neergezet item is meteen geselecteerd, zodat je het kunt bijdraaien
      if (state.tool.kind === 'item') {
        const selected = `i${state.map.nextId}`;
        const item = res.map.items.get(selected);
        const planting = item && isTree(item.type)
          ? { type: item.type, anchor: item.anchor, rotation: item.rotation } : undefined;
        return { ...committed, selected, planting };
      }
      return { ...committed, selected: null };
    }
    case 'undo': {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return keepSelection({
        ...state,
        planting: undefined,
        map: prev,
        past: state.past.slice(0, -1),
        future: [state.map, ...state.future],
        route: null,
      });
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return keepSelection({ ...state, planting: undefined, map: next, past: [...state.past, state.map], future: rest, route: null });
    }
    case 'replaceMap':
      return {
        ...state,
        planting: undefined,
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
    case 'item':
      return ITEMS[tool.type].name;
  }
}

export const routeKeys = (route: readonly Hex[] | null) => new Set((route ?? []).map(hexKey));
