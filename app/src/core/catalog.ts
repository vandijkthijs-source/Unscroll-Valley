import { Dir, Hex, hex } from './hex';

/** Ondergrond waarop iets mag staan. */
export type Surface = 'land' | 'water';

export type ItemCategory = 'gebouw' | 'natuur' | 'brug';

export type ItemDef = {
  readonly id: ItemTypeId;
  readonly name: string;
  readonly category: ItemCategory;
  /** Bestandsnaam van het model in assets/models (zonder .glb). */
  readonly model: string;
  /** Hexen die het item bezet, relatief aan het anker, bij draaiing 0. */
  readonly footprint: readonly Hex[];
  readonly surface: Surface;
  /**
   * Richtingen (bij draaiing 0) waarin het item op het padennet aansluit.
   * Gebouwen: de deur. Brug: beide landhoofden.
   */
  readonly connectors: readonly Dir[];
  /** Kan Teun erover lopen (brug) of alleen naar binnen via de deur (gebouw)? */
  readonly walk: 'over' | 'bestemming' | 'nee';
  /** Zandvlak (erf) onder het item tekenen. */
  readonly yard: boolean;
  /** Schaal van het model. */
  readonly scale?: number;
  /**
   * Bouwfases en verbouwingen, van bouwplek tot uitgebouwd. Een nieuw geplaatst
   * item begint bij fase 0. Bewoners gaan pas naar binnen vanaf fase `ready`.
   */
  readonly stages?: readonly { readonly model: string; readonly name: string }[];
  readonly ready?: number;
  /** Werklus (bewoners aan het timmeren) en de fases waarin die te zien is. */
  readonly work?: { readonly model: string; readonly stages: readonly number[] };
};

export const ITEM_TYPE_IDS = [
  'sprokkelhut',
  'voedsel',
  'vistent',
  'huis_trapgevel',
  'bakkerij',
  'molen',
  'brug',
  'zomereik',
  'els',
  'linde',
  'jonge_eik',
  'jonge_linde',
  'struweel_els',
  'struweel_linde',
  'zwerfkeien',
  'veldbloemen',
  'graanakker',
  'kampvuur',
  'lindenhuisje',
  'houtstapel',
  'steenstapel',
] as const;

export type ItemTypeId = (typeof ITEM_TYPE_IDS)[number];

const ONE: readonly Hex[] = [hex(0, 0)];

function building(id: ItemTypeId, name: string): ItemDef {
  return {
    id,
    name,
    category: 'gebouw',
    model: id,
    footprint: ONE,
    surface: 'land',
    connectors: [0],
    walk: 'bestemming',
    yard: true,
  };
}

function nature(id: ItemTypeId, name: string, scale?: number): ItemDef {
  return {
    id,
    name,
    category: 'natuur',
    model: id,
    footprint: ONE,
    surface: 'land',
    connectors: [],
    walk: 'nee',
    yard: false,
    scale,
  };
}

export const ITEMS: Readonly<Record<ItemTypeId, ItemDef>> = {
  sprokkelhut: building('sprokkelhut', 'Sprokkelhut'),
  vistent: { ...building('vistent', 'Visserstentje'), connectors: [0, 2, 3, 4, 5], walk: 'nee' },
  voedsel: { ...building('voedsel', 'Voedselopslag'), connectors: [0, 1, 2, 3, 4, 5], walk: 'nee' },
  huis_trapgevel: building('huis_trapgevel', 'De trapgevel'),
  bakkerij: building('bakkerij', 'Het warme brood'),
  molen: building('molen', 'Korenmolen De Zwaluw'),
  brug: {
    id: 'brug',
    name: 'Eikenhouten brug',
    category: 'brug',
    model: 'brug_eiken',
    footprint: ONE,
    surface: 'water',
    connectors: [0, 3],
    walk: 'over',
    yard: false,
    stages: [
      { model: 'brug_uitzetten', name: 'Uitzetten' },
      { model: 'brug_landhoofden', name: 'Landhoofden' },
      { model: 'brug_draagbalken', name: 'Draagbalken' },
      { model: 'brug_dek', name: 'Brugdek' },
      { model: 'brug_eiken', name: 'Af' },
      { model: 'brug_verbouwing', name: 'Verbouwing' },
      { model: 'brug_lantaarn', name: 'Lantaarnbrug' },
    ],
    ready: 4,
    work: { model: 'brug_werk', stages: [2] },
  },
  zomereik: nature('zomereik', 'Zomereik'),
  els: nature('els', 'Els'),
  linde: nature('linde', 'Linde'),
  jonge_eik: nature('jonge_eik', 'Jonge eik'),
  jonge_linde: nature('jonge_linde', 'Jonge linde'),
  struweel_els: nature('struweel_els', 'Struweel'),
  struweel_linde: nature('struweel_linde', 'Lindestruweel'),
  zwerfkeien: nature('zwerfkeien', 'Zwerfkeien'),
  veldbloemen: nature('veldbloemen', 'Veldbloemen'),
  kampvuur: {
    id: 'kampvuur',
    name: 'Kampvuur',
    category: 'gebouw',
    model: 'kampvuur',
    footprint: ONE,
    surface: 'land',
    // geen deur: paden komen van vier kanten binnen; in richting 1 en 4 staan de zitstammen
    connectors: [0, 2, 3, 5],
    // bewoners lopen erheen en weer weg, net als naar een gebouw
    walk: 'bestemming',
    yard: false,
    // brandstanden: tijdens het rusten brandt het vuur op (fel, laag, smeulend); alle standen zijn bruikbaar
    stages: [
      { model: 'kampvuur', name: 'Fel' },
      { model: 'kampvuur_laag', name: 'Laag' },
      { model: 'kampvuur_smeulend', name: 'Smeulend' },
    ],
    ready: 0,
  },
  lindenhuisje: {
    ...building('lindenhuisje', 'Het Lindenhuisje'),
    stages: [
      { model: 'lindenhuisje_bouwplek', name: 'Bouwplek' },
      { model: 'lindenhuisje_fundering', name: 'Fundering' },
      { model: 'lindenhuisje_skelet', name: 'Skelet' },
      { model: 'lindenhuisje_dak', name: 'Dak' },
      { model: 'lindenhuisje', name: 'Af' },
      { model: 'lindenhuisje_verbouwing', name: 'Verbouwing' },
      { model: 'lindenhuisje_uitgebouwd', name: 'Uitgebouwd' },
    ],
    ready: 4,
    work: { model: 'lindenhuisje_werk', stages: [2] },
  },
  steenstapel: {
    ...building('steenstapel', 'Steenstapel'),
    connectors: [0, 1, 2, 3, 4, 5],
    walk: 'nee',
    yard: false,
  },
  houtstapel: {
    id: 'houtstapel',
    name: 'Houtstapel',
    category: 'gebouw',
    model: 'houtstapel_groot',
    footprint: ONE,
    surface: 'land',
    // voorraad: een pad sluit van elke kant aan op het erf, maar bewoners lopen er niet doorheen
    connectors: [0, 1, 2, 3, 4, 5],
    walk: 'nee',
    yard: false,
    // de stapel groeit met het spaarhout; alle standen zijn bruikbaar
    stages: [
      { model: 'houtstapel_klein', name: 'Klein' },
      { model: 'houtstapel_middel', name: 'Middel' },
      { model: 'houtstapel_groot', name: 'Groot' },
    ],
    ready: 0,
  },
  graanakker: {
    ...nature('graanakker', 'Graanakker'),
    model: 'graan_rijp',
    stages: [
      { model: 'graan_grond', name: 'Zaaigrond' },
      { model: 'graan_kiem', name: 'Kiemen' },
      { model: 'graan_groen', name: 'Groen graan' },
      { model: 'graan_rijp', name: 'Rijpe aren' },
    ],
    ready: 0,
    connectors: [4],
  },
};

export function isItemTypeId(x: unknown): x is ItemTypeId {
  return typeof x === 'string' && (ITEM_TYPE_IDS as readonly string[]).includes(x);
}

/** Aantal grasvarianten (V2 Weide1 t/m 6). */
export const GRASS_VARIANTS = 6;
