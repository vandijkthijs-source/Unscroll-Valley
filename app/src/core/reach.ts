/**
 * Waar kunnen de bewoners komen? Vanaf het kampvuur lopen ze over land en over afgebouwde bruggen
 * (core/meeting.ts explore). Aan de andere kant van het water kun je niets bouwen of veranderen
 * tot daar een brug naartoe ligt.
 */
import { Hex, hexKey, neighbors } from './hex';
import { StadMap } from './map';
import { explore } from './meeting';

const cache = new WeakMap<StadMap, Set<string> | null>();

function area(map: StadMap): Set<string> | null {
  if (cache.has(map)) return cache.get(map)!;
  const fire = [...map.items.values()].find((i) => i.type === 'kampvuur');
  const set = fire ? new Set(explore(map, fire.anchor).keys()) : null;
  cache.set(map, set);
  return set;
}

/** Zonder kampvuur (werkbank) is alles bereikbaar. Anders: de tegel of een buur is begaanbaar. */
export function reachable(map: StadMap, at: Hex): boolean {
  const set = area(map);
  if (!set) return true;
  return set.has(hexKey(at)) || neighbors(at).some((n) => set.has(hexKey(n)));
}

export const UNREACHABLE = 'Hier kunnen je bewoners niet komen. Bouw eerst een brug.';
