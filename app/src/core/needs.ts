/**
 * Behoeften per bewoner: honger en warmte (later ook geluk).
 *
 * De tijd loopt alleen tijdens het rusten: elke rustminuut zakt de verzadiging een beetje,
 * plukken de bewoners bessen van de struiken rond het vuur, en eten ze als ze trek krijgen.
 * Het kampvuur brandt een vast aantal minuten per ronde (langer met houtstapels); daarna
 * koelt wie geen huis heeft af. Honger en kou kosten geen focustijd; ze krijgen later een gevolg via geluk.
 *
 * Alles hier is puur. Waarden lopen van 0 (op) tot 100 (vol).
 */
import { ItemTypeId } from './catalog';
import { Hex, hexDistance, parseHexKey } from './hex';
import { Placed, StadMap, isReady } from './map';
import { emptyFood, storeFood } from './fishing';
import { BALANS } from './tasks';

/** Alle knoppen voor honger en kou in één tabel, zodat ze snel bij te stellen zijn. */
export const BEHOEFTEN = {
  /** Verzadiging en warmte waarmee een nieuwe bewoner begint. */
  start: { verzadiging: 80, warmte: 80 },
  /** Bessen in de voorraad bij een nieuw kamp. */
  startVoorraad: 6,
  /** Zoveel bessen passen in de voorraad. */
  maxVoorraad: 30,
  /** Verzadiging eraf per rustminuut. */
  hongerPerMinuut: 0.4,
  /** Een bewoner eet als de verzadiging hieronder zakt; één portie bessen geeft dit erbij. */
  eetOnder: 55,
  portie: 30,
  /** Struiken binnen deze afstand van het vuur worden geplukt; elk geeft zoveel porties per minuut. */
  plukAfstand: 3,
  bessenPerStruikPerMinuut: 1 / 60,
  struiken: ['struweel_els', 'struweel_linde'] as readonly ItemTypeId[],
  /** Het vuur brandt zoveel minuten per ronde, plus extra per houtstapel (tot een maximum). */
  vuurMinuten: 30,
  vuurPerStapel: 30,
  maxVuurMinuten: 120,
  /** Warmte erbij per minuut bij een brandend vuur; eraf zonder vuur en zonder huis. */
  opwarmen: 1,
  afkoelen: 0.8,
  /** In een huis zakt niemand onder deze warmte; ze warmen er langzaam naartoe op. */
  huisWarmte: 75,
  huisOpwarmen: 0.3,
  /** Voedselkraam: de bewoners vissen zelf als de kraam dicht bij het water staat. */
  visAfstand: 4,
  visPerKraamPerMinuut: 1 / 20,
  maxVisPerKraam: 12,
  /** Vis vult meer dan bessen; ze eten eerst vis. */
  visPortie: 40,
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
};

export type Needs = {
  readonly people: readonly Person[];
  /** Porties bessen in de voorraad (mag een breuk zijn: plukken gaat geleidelijk). */
  readonly food: number;
  /** Vis in de voedselkramen (alleen ter weergave; de vis zelf ligt in de kramen op de kaart). */
  readonly fish?: number;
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

export const START_NEEDS: Needs = { people: [newPerson(1), newPerson(2)], food: BEHOEFTEN.startVoorraad };

/** Evenveel personen als bewoners: nieuwe erbij met startwaarden, wie er niet meer is valt weg. */
export function syncPeople(needs: Needs, count: number): Needs {
  if (needs.people.length === count) return needs;
  const people = needs.people.slice(0, count);
  for (let id = people.length + 1; id <= count; id++) people.push(newPerson(id));
  return { ...needs, people };
}

function camp(map: StadMap): Hex | undefined {
  for (const item of map.items.values()) if (item.type === 'kampvuur') return item.anchor;
  return undefined;
}

/** Struiken die de bewoners vanaf het vuur plukken. */
export function berryBushes(map: StadMap): number {
  const fire = camp(map);
  if (!fire) return 0;
  let n = 0;
  for (const item of map.items.values()) {
    if (BEHOEFTEN.struiken.includes(item.type) && hexDistance(item.anchor, fire) <= BEHOEFTEN.plukAfstand) n++;
  }
  return n;
}

/** Hoe lang het vuur per ronde brandt. Zonder vuur: 0. */
export function fireMinutes(map: StadMap): number {
  if (!camp(map)) return 0;
  let piles = 0;
  for (const item of map.items.values()) if (item.type === 'houtstapel' && isReady(item)) piles++;
  return Math.min(BEHOEFTEN.maxVuurMinuten, BEHOEFTEN.vuurMinuten + piles * BEHOEFTEN.vuurPerStapel);
}

/** Afgebouwde voedselkramen met water binnen bereik: daar vissen de bewoners vanzelf. */
export function fishingStalls(map: StadMap): Placed[] {
  const water: Hex[] = [];
  for (const [key, cell] of map.cells) if (cell.terrain.kind === 'water') water.push(parseHexKey(key));
  return [...map.items.values()].filter(item => item.type === 'voedsel' && isReady(item)
    && water.some(w => hexDistance(w, item.anchor) <= BEHOEFTEN.visAfstand));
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
  stalls.forEach((stall, i) => {
    const vis = i === stalls.length - 1 ? left : Math.min(left, BEHOEFTEN.maxVisPerKraam);
    left -= vis;
    if ((stall.food?.vis ?? 0) !== vis) out = storeFood(out, stall.id, { ...(stall.food ?? emptyFood), vis });
  });
  return out;
}

/** Bedden: zoveel bewoners slapen binnen (afgebouwde huizen). */
export function beds(map: StadMap): number {
  let n = 0;
  for (const item of map.items.values()) if (isReady(item)) n += BALANS.bewonersPerHuis[item.type] ?? 0;
  return n;
}

export type Condition = { readonly label: string; readonly level: 'goed' | 'trek' | 'nood' };

export function hungerState(p: Person): Condition {
  if (p.fullness >= 70) return { label: 'Verzadigd', level: 'goed' };
  if (p.fullness >= BEHOEFTEN.trek) return { label: 'Trek', level: 'goed' };
  if (p.fullness >= BEHOEFTEN.nood) return { label: 'Hongerig', level: 'trek' };
  return { label: 'Uitgehongerd', level: 'nood' };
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
  readonly picked: number;
  readonly eaten: number;
  /** Vis gevangen en opgegeten; `fish` = wat er daarna in de kramen ligt. */
  readonly caught: number;
  readonly fishEaten: number;
  readonly fish: number;
  /** Minuten dat het vuur brandde. */
  readonly burned: number;
};

/**
 * Laat `minutes` rustminuten verlopen. Wie in bed ligt: de eerste bewoners zolang er
 * bedden zijn. Werkt ook met een deel van een minuut (voor wat je tijdens het rusten ziet).
 */
export function passMinutes(needs: Needs, map: StadMap, minutes: number): NeedsResult {
  const B = BEHOEFTEN;
  const bushes = berryBushes(map);
  const burn = fireMinutes(map);
  const sheltered = beds(map);
  let food = needs.food;
  const people = needs.people.map(p => ({ ...p }));
  let work = 0;
  let picked = 0;
  let eaten = 0;
  const stalls = people.length ? fishingStalls(map).length : 0;
  const fishCap = Math.max(fishStock(map), stalls * B.maxVisPerKraam);
  let fish = fishStock(map);
  let caught = 0;
  let fishEaten = 0;
  for (let t = 0; t < minutes - 1e-9; t++) {
    const step = Math.min(1, minutes - t);
    const gain = Math.min(B.maxVoorraad - food, bushes * B.bessenPerStruikPerMinuut * step);
    if (gain > 0) {
      food += gain;
      picked += gain;
    }
    const catchNow = Math.min(fishCap - fish, stalls * B.visPerKraamPerMinuut * step);
    if (catchNow > 0) {
      fish += catchNow;
      caught += catchNow;
    }
    const warm = t < burn;
    people.forEach((p, i) => {
      work += workRate(p) * step;
      p.fullness = clamp(p.fullness - B.hongerPerMinuut * step);
      if (p.fullness < B.eetOnder && fish >= 1) {
        fish -= 1;
        fishEaten += 1;
        p.fullness = clamp(p.fullness + B.visPortie);
      } else if (p.fullness < B.eetOnder && food >= 1) {
        food -= 1;
        eaten += 1;
        p.fullness = clamp(p.fullness + B.portie);
      }
      if (warm) p.warmth = clamp(p.warmth + B.opwarmen * step);
      else if (i < sheltered) p.warmth = p.warmth < B.huisWarmte ? Math.min(B.huisWarmte, p.warmth + B.huisOpwarmen * step) : p.warmth;
      else p.warmth = clamp(p.warmth - B.afkoelen * step);
    });
  }
  return { needs: { people, food, fish }, work, picked, eaten, caught, fishEaten, fish, burned: Math.min(burn, minutes) };
}

/** Een tip voor deze bewoner, of null als alles goed gaat. */
export function adviceFor(p: Person, needs: Needs, map: StadMap): string | null {
  if (p.fullness < BEHOEFTEN.trek) {
    if (needs.food < 1 && (needs.fish ?? 0) < 1) {
      return berryBushes(map)
        ? 'De bessen zijn op. Plant meer struiken bij het vuur of focus korter.'
        : 'Er zijn geen bessenstruiken bij het vuur. Plant struweel binnen 3 tegels of bouw een voedselkraam aan het water.';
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
  const r = raw as { people?: unknown; food?: unknown } | null;
  if (!r || !Array.isArray(r.people)) return undefined;
  const people: Person[] = [];
  for (const x of r.people as Record<string, unknown>[]) {
    if (!x || !isNum(x.id) || !isNum(x.fullness) || !isNum(x.warmth)) continue;
    people.push({
      id: Math.floor(x.id),
      name: typeof x.name === 'string' && x.name ? x.name : nameFor(Math.floor(x.id)),
      fullness: clamp(x.fullness),
      warmth: clamp(x.warmth),
    });
  }
  return { people, food: isNum(r.food) ? Math.min(BEHOEFTEN.maxVoorraad, Math.max(0, r.food)) : BEHOEFTEN.startVoorraad };
}
