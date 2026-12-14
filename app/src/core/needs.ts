/**
 * Behoeften per bewoner: honger en warmte (later ook geluk).
 *
 * De tijd loopt alleen tijdens het rusten: elke rustminuut zakt de verzadiging een beetje,
 * eten de bewoners vis en brood als ze trek krijgen.
 * Het kampvuur brandt een vast aantal minuten per ronde (langer met houtstapels); daarna
 * koelt wie geen huis heeft af tot de bewoners het vuur weer opstoken. Honger en kou kosten geen focustijd; ze krijgen later een gevolg via geluk.
 *
 * Alles hier is puur. Waarden lopen van 0 (op) tot 100 (vol).
 */
import { Hex } from './hex';
import { Placed, StadMap, isReady } from './map';
import { FOOD_LIMIT, emptyFood, fishingPlan, storeFood } from './fishing';
import { housingCapacity } from './tasks';

/** Alle knoppen voor honger en kou in één tabel, zodat ze snel bij te stellen zijn. */
export const BEHOEFTEN = {
  /** Verzadiging en warmte waarmee een nieuwe bewoner begint. */
  start: { verzadiging: 80, warmte: 80 },
  /** Verzadiging eraf per rustminuut. */
  hongerPerMinuut: 0.4,
  /** Een bewoner eet als de verzadiging hieronder zakt. */
  eetOnder: 55,
  /** Het vuur brandt zoveel minuten per ronde, plus extra per houtstapel (tot een maximum). */
  vuurMinuten: 30,
  vuurPerStapel: 30,
  maxVuurMinuten: 120,
  /** Warmte erbij per minuut bij een brandend vuur; eraf zonder vuur en zonder huis. */
  opwarmen: 1.5,
  afkoelen: 0.8,
  /** In een huis zakt niemand onder deze warmte; ze warmen er langzaam naartoe op. */
  huisWarmte: 75,
  huisOpwarmen: 0.3,
  /** Vissen bij een steiger met bereikbare voedselopslag. */
  visPerKraamPerMinuut: 1 / 20,
  maxVisPerKraam: FOOD_LIMIT.vis,
  /** Waar mogelijk wisselen ze vis en brood af. */
  visPortie: 40,
  broodPortie: 35,
  /** Grenzen voor de toestand; daaronder werkt een bewoner minder hard. */
  trek: 40,
  nood: 15,
  werkBijTrek: 0.75,
  werkBijNood: 0.5,
} as const;

export type Person = {
  readonly id: number;
  readonly name: string;
  /** 100 = vol, 0 = uitgehongerd. */
  readonly fullness: number;
  /** 100 = warm, 0 = onderkoeld. */
  readonly warmth: number;
  readonly lastMeal?: 'vis' | 'brood';
  readonly meals?: number;
};

export type Needs = {
  readonly people: readonly Person[];
  /** Vis in de voedselkramen (alleen ter weergave; de vis zelf ligt in de kramen op de kaart). */
  readonly fish?: number;
  readonly bread?: number;
};

const NAMES = ['Teun', 'Lotte', 'Bram', 'Fien', 'Joris', 'Sanne', 'Kees', 'Mien', 'Wout', 'Roos', 'Gijs', 'Noor'];

export function nameFor(id: number): string {
  const base = NAMES[(id - 1) % NAMES.length];
  const round = Math.floor((id - 1) / NAMES.length);
  return round ? `${base} ${round + 1}` : base;
}

export function newPerson(id: number): Person {
  return { id, name: nameFor(id), fullness: BEHOEFTEN.start.verzadiging, warmth: BEHOEFTEN.start.warmte };
}

export const START_NEEDS: Needs = { people: [newPerson(1), newPerson(2)] };

/** Evenveel personen als bewoners: nieuwe erbij met startwaarden, wie er niet meer is valt weg. */
export function syncPeople(needs: Needs, count: number): Needs {
  if (needs.people.length === count) return needs;
  const people = needs.people.slice(0, count);
  for (let id = people.length + 1; id <= count; id++) people.push(newPerson(id));
  return { ...needs, people };
}

/** Alleen Teun en Lotte eten zelfstandig. Extra bedden leveren geen eters op. */
export function needsOf(progress: { needs?: Needs }): Needs {
  return syncPeople(progress.needs ?? START_NEEDS, START_NEEDS.people.length);
}

function camp(map: StadMap): Hex | undefined {
  for (const item of map.items.values()) if (item.type === 'kampvuur') return item.anchor;
  return undefined;
}

/** Hoe lang het vuur per ronde brandt. Zonder vuur: 0. */
export function fireMinutes(map: StadMap): number {
  if (!camp(map)) return 0;
  let piles = 0;
  for (const item of map.items.values()) if (item.type === 'houtstapel' && isReady(item)) piles++;
  return Math.min(BEHOEFTEN.maxVuurMinuten, BEHOEFTEN.vuurMinuten + piles * BEHOEFTEN.vuurPerStapel);
}

const stallRoutes = new WeakMap<StadMap, Placed[]>();

// Alle bereikbare kramen, zodat een volle kist de volgende vrije niet blokkeert.
export function fishingStalls(map: StadMap): Placed[] {
  const cached = stallRoutes.get(map);
  if (cached) return cached;
  const fire = camp(map);
  if (!fire) return [];
  const items = [...map.items.values()];
  if (!items.some(i => i.type === 'vistent')) return [];
  const stalls = items.filter(i => i.type === 'voedsel' && fishingPlan(map, [fire, fire], i.id));
  stallRoutes.set(map, stalls);
  return stalls;
}

/** Vis die nu in alle voedselkramen ligt. */
export function fishStock(map: StadMap): number {
  let n = 0;
  for (const item of map.items.values()) if (item.type === 'voedsel') n += item.food?.vis ?? 0;
  return n;
}

/** Zet `total` vis terug in de kramen: eerst de kramen bij het water, elk tot hij vol is. */
export function storeFish(map: StadMap, total: number): StadMap {
  const stalls = [...map.items.values()].filter(item => item.type === 'voedsel');
  if (!stalls.length) return map;
  const fishing = new Set(fishingStalls(map).map(s => s.id));
  stalls.sort((a, b) => Number(fishing.has(b.id)) - Number(fishing.has(a.id)) || a.id.localeCompare(b.id));
  let left = Math.max(0, Math.floor(total));
  let out = map;
  stalls.forEach(stall => {
    const vis = Math.min(left, BEHOEFTEN.maxVisPerKraam);
    left -= vis;
    if ((stall.food?.vis ?? 0) !== vis) out = storeFood(out, stall.id, { ...(stall.food ?? emptyFood), vis });
  });
  return out;
}

/** Bedden: zoveel bewoners slapen binnen (afgebouwde huizen). */
export function beds(map: StadMap): number {
  let n = 0;
  for (const item of map.items.values()) n += housingCapacity(item);
  return n;
}

export type Condition = { readonly label: string; readonly level: 'goed' | 'trek' | 'nood' };

export function hungerState(p: Person): Condition {
  if (p.fullness >= 70) return { label: 'Verzadigd', level: 'goed' };
  if (p.fullness >= BEHOEFTEN.trek) return { label: 'Trek', level: 'goed' };
  if (p.fullness >= BEHOEFTEN.nood) return { label: 'Hongerig', level: 'trek' };
  return { label: 'Uitgehongerd', level: 'nood' };
}

export function needsFood(p: Person, needs: Needs) {
  return p.fullness < BEHOEFTEN.trek || (p.fullness < BEHOEFTEN.eetOnder &&
      (needs.fish ?? 0) < 1 && (needs.bread ?? 0) < 1);
}

export function moodFor(p: Person, needs: Needs) {
  if (p.warmth < BEHOEFTEN.trek) return 'koud';
  if (needsFood(p, needs)) return 'verdrietig';
}

export function warmthState(p: Person): Condition {
  if (p.warmth >= 70) return { label: 'Warm', level: 'goed' };
  if (p.warmth >= BEHOEFTEN.trek) return { label: 'Fris', level: 'goed' };
  if (p.warmth >= BEHOEFTEN.nood) return { label: 'Koud', level: 'trek' };
  return { label: 'Onderkoeld', level: 'nood' };
}

function factor(value: number): number {
  return value < BEHOEFTEN.nood ? BEHOEFTEN.werkBijNood : value < BEHOEFTEN.trek ? BEHOEFTEN.werkBijTrek : 1;
}

/** Hoe hard iemand werkt, 0.5 … 1: de zwaarste van honger en kou telt. */
export function workRate(p: Person): number {
  return Math.min(factor(p.fullness), factor(p.warmth));
}

const clamp = (x: number) => Math.min(100, Math.max(0, x));

export type NeedsResult = {
  readonly needs: Needs;
  /** Werk dat de bewoners echt deden (bewonerminuten, met honger en kou meegerekend). */
  readonly work: number;
  /** Vis gevangen en opgegeten; `fish` = wat er daarna in de kramen ligt. */
  readonly caught: number;
  readonly fishEaten: number;
  readonly breadEaten: number;
  readonly changes: FoodChange[];
  readonly litAt: number;
  readonly fish: number;
  /** Minuten dat het vuur brandde. */
  readonly burned: number;
};

export type FoodChange = { id: string; vis: number; brood: number };

export function applyFood(map: StadMap, changes: readonly FoodChange[]) {
  let next = map;
  for (const change of changes) {
    const stall = next.items.get(change.id);
    if (stall?.type !== 'voedsel') continue;
    const food = stall.food ?? emptyFood;
    next = storeFood(next, stall.id, { ...food,
      vis: Math.max(0, food.vis + change.vis), brood: Math.max(0, food.brood + change.brood) });
  }
  return next;
}

/**
 * Laat `minutes` rustminuten verlopen. Wie in bed ligt: de eerste bewoners zolang er
 * bedden zijn. Werkt ook met een deel van een minuut (voor wat je tijdens het rusten ziet).
 */
export function passMinutes(needs: Needs, map: StadMap, minutes: number, atFire = false): NeedsResult {
  const B = BEHOEFTEN;
  const burn = fireMinutes(map);
  const sheltered = beds(map);
  const people = needs.people.map(p => ({ ...p }));
  let work = 0;
  const shops = [...map.items.values()].filter(i => i.type === 'voedsel').map(item => ({
    item, vis: item.food?.vis ?? 0, brood: item.food?.brood ?? 0,
  }));
  const tents = !atFire && minutes && people.length ? [...map.items.values()].filter(i => i.type === 'vistent').length : 0;
  const fishing = tents ? fishingStalls(map).map(s => shops.find(i => i.item.id === s.id)!) : [];
  let caught = 0, fishEaten = 0, breadEaten = 0, burned = 0, litAt = 0;
  for (let t = 0; t < minutes - 1e-9; t++) {
    const step = Math.min(1, minutes - t);
    let available = tents;
    for (const shop of fishing) {
      if (!available) break;
      if (shop.vis >= B.maxVisPerKraam) continue;
      available--;
      const gain = Math.max(0, Math.min(B.maxVisPerKraam - shop.vis, B.visPerKraamPerMinuut * step));
      shop.vis += gain;
      caught += gain;
    }
    // Zodra iemand het koud krijgt wakkeren ze het smeulende vuur weer aan.
    if (burn && t >= litAt + burn && people.some(p => p.warmth < B.trek)) litAt = t;
    const warm = t < litAt + burn;
    if (warm) burned += step;
    people.forEach((p, i) => {
      if (!atFire) {
        work += workRate(p) * step;
        p.fullness = clamp(p.fullness - B.hongerPerMinuut * step);
      }
      if (p.fullness < B.eetOnder) {
        const fish = shops.find(s => s.vis >= 1 - 1e-9);
        const bread = shops.find(s => s.brood >= 1);
        if (fish && (!bread || p.lastMeal !== 'vis')) {
          fish.vis = Math.max(0, fish.vis - 1);
          fishEaten++;
          p.lastMeal = 'vis';
          p.meals = (p.meals ?? 0) + 1;
          p.fullness = clamp(p.fullness + B.visPortie);
        } else if (bread) {
          bread.brood--;
          breadEaten++;
          p.lastMeal = 'brood';
          p.meals = (p.meals ?? 0) + 1;
          p.fullness = clamp(p.fullness + B.broodPortie);
        }
      }
      if (warm) p.warmth = clamp(p.warmth + (atFire ? 5 : B.opwarmen) * step);
      else if (i < sheltered) p.warmth = p.warmth < B.huisWarmte ? Math.min(B.huisWarmte, p.warmth + B.huisOpwarmen * step) : p.warmth;
      else p.warmth = clamp(p.warmth - B.afkoelen * step);
    });
  }
  const changes = shops.map(({ item, vis, brood }) => ({
    id: item.id, vis: Math.floor(vis + 1e-9) - (item.food?.vis ?? 0), brood: brood - (item.food?.brood ?? 0),
  })).filter(c => c.vis || c.brood);
  const fish = shops.reduce((sum, s) => sum + s.vis, 0);
  const bread = shops.reduce((sum, s) => sum + s.brood, 0);
  return { needs: { people, fish, bread }, work, caught, fishEaten, breadEaten, fish, burned, litAt, changes };
}

/** Een tip voor deze bewoner, of null als alles goed gaat. */
export function adviceFor(p: Person, needs: Needs, map: StadMap): string | null {
  if (p.fullness < BEHOEFTEN.trek) {
    if ((needs.fish ?? fishStock(map)) < 1 && (needs.bread ?? 0) < 1) {
      return 'Zorg voor vis of brood in de voedselopslag.';
    }
    return 'Eet tijdens de volgende focusronde.';
  }
  if (p.warmth < BEHOEFTEN.trek) {
    return `Het vuur brandt ${fireMinutes(map)} minuten per ronde. Leg een houtstapel neer of bouw een huisje.`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Opslag (in de rustvoortgang)

const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

export function readNeeds(raw: unknown): Needs | undefined {
  const r = raw as { people?: unknown } | null;
  if (!r || !Array.isArray(r.people)) return undefined;
  const people: Person[] = [];
  for (const x of r.people as Record<string, unknown>[]) {
    if (!x || !isNum(x.id) || !isNum(x.fullness) || !isNum(x.warmth)) continue;
    people.push({
      id: Math.floor(x.id),
      name: typeof x.name === 'string' && x.name ? x.name : nameFor(Math.floor(x.id)),
      fullness: clamp(x.fullness),
      warmth: clamp(x.warmth),
      ...(x.lastMeal === 'vis' || x.lastMeal === 'brood' ? { lastMeal: x.lastMeal, meals: isNum(x.meals) ? Math.max(0, Math.floor(x.meals)) : 0 } : {}),
    });
  }
  return { people };
}

/** Momentopname voor de bewonerskaart. De bedvolgorde volgt passMinutes. */
export function profileFor(p: Person, needs: Needs, map: StadMap, life?: import('./village').Village) {
  const index = needs.people.findIndex(other => other.id === p.id);
  const home = index >= 0 && index < beds(map);
  const social = Math.min(100, 25 + 20 * (needs.people.length - 1) + (life?.party ? 5 : 0));
  const comfort = home ? (life?.flowers ? 95 : 90) : 30;
  const happiness = Math.round((3 * (p.fullness + p.warmth + social) + comfort) / 10);
  const line = p.fullness < BEHOEFTEN.eetOnder && (needs.fish ?? fishStock(map)) < 1 && (needs.bread ?? 0) < 1
    ? (p.id === 1 ? 'Ik heb honger… Is er nog iets te eten?' : 'Mijn buik rommelt… Is er nog eten?')
    : p.warmth < BEHOEFTEN.trek ? (p.id === 1 ? 'Ik heb het koud… Mag ik dichter bij het vuur?' : 'Ik bibber… Kunnen we het vuur opstoken?') : villageWish(p, map, home);
  // Ook bij een gedeelde wens spreken latere bewoners een andere dorpsgenoot aan.
  const friend = needs.people[index - 1];
  const wish = index >= 2 && friend ? `${friend.name}, ${line[0].toLowerCase()}${line.slice(1)}` : line;
  return { social, comfort, happiness, wish };
}

function villageWish(p: Person, map: StadMap, home: boolean): string {
  const hungry = p.fullness < BEHOEFTEN.trek;
  const first = p.id % 2 === 1;
  const shelter = first ? 'Had ik maar een eigen huisje…' : 'Ik droom van een huisje met een warm bed.';
  if (!hungry && !home && (first || p.warmth < BEHOEFTEN.trek)) return shelter;

  const types = new Set([...map.items.values()].map(item => item.type));
  if (!types.has('voedsel')) {
    return first ? 'Een kraampje voor ons eten zou fijn zijn.' : 'Hadden we maar een plek om ons eten te bewaren…';
  }
  if (!types.has('vistent')) return first ? 'Ik wil een visserstentje aan het water.' : 'Zullen we een steiger aan de rivier bouwen?';
  if (!fishingStalls(map).length) return first ? 'Ik zoek een vrij pad naar de steiger.' : 'Hoe komen we bij de vissteiger?';
  if (!home && !hungry) return shelter;
  if (!types.has('graanakker')) return first ? 'Ik zou graag zelf graan verbouwen.' : 'Zullen we een akkertje aanleggen?';
  if (!types.has('molen')) return first ? 'Met een molen kunnen we brood bakken.' : 'Ik wil ons graan tot meel malen.';
  if (!home) return shelter;
  return first ? 'Zullen we samen gaan vissen?' : 'Zullen we samen brood bakken?';
}
