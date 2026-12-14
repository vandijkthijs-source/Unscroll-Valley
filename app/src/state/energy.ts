/**
 * Rusttijd als munt: elke minuut rusten levert één minuut op (honger en kou drukken dat,
 * zie core/needs.ts). Bouwen kost rusttijd; na de timer bouw je vrij op de kaart.
 * Alle prijzen in minuten, in één tabel, zodat ze snel bij te stellen zijn.
 * (De naam ENERGIE is gebleven; de waarden zijn minuten.)
 */
import { ITEMS, ItemTypeId } from '../core/catalog';
import type { TileChange, Tool } from './sandbox';

const UUR = 60;

export const ENERGIE = {
  gras: 20,
  water: 30,
  pad: 1 * UUR,
  /** Iets weghalen: minstens dit, en een kwart van wat het bouwen kostte. Verplaatsen is gratis. */
  weg: 10,
  /** Per soort; anders per categorie. */
  item: {
    lindenhuisje: 10 * UUR,
    voedsel: 4 * UUR,
    vistent: 2 * UUR,
    sprokkelhut: 5 * UUR,
    houtstapel: 2 * UUR,
    steenstapel: 2 * UUR,
    kampvuur: 2 * UUR,
    brug: 6 * UUR,
    huis_trapgevel: 14 * UUR,
    bakkerij: 14 * UUR,
    molen: 20 * UUR,
    veldbloemen: 15,
    struweel_els: 45,
    struweel_linde: 45,
    zwerfkeien: 30,
    jonge_eik: 1 * UUR,
    jonge_linde: 1 * UUR,
  } as Partial<Record<ItemTypeId, number>>,
  categorie: { gebouw: 10 * UUR, natuur: 2 * UUR, brug: 6 * UUR },
} as const;

/** Rusttijd leesbaar: 45m, 4u, 1u 30m. */
export function formatTime(minutes: number): string {
  const m = Math.max(0, Math.floor(minutes));
  const h = Math.floor(m / UUR);
  const rest = m % UUR;
  if (!h) return `${rest}m`;
  return rest ? `${h}u ${rest}m` : `${h}u`;
}

/** Weghalen kost ook focustijd: zo maak je je omgeving langzaam naar je eigen wil. */
export function removeCost(type: ItemTypeId): number {
  return Math.max(ENERGIE.weg, Math.ceil(toolCost({ kind: 'item', type }) / 4));
}

/** Een lege tegel veranderen: pad weghalen, afgraven tot water of dempen tot gras. */
export function tileCost(change: TileChange): number {
  return change === 'pad' ? ENERGIE.weg : ENERGIE[change];
}

/** Uitbouwen kost de helft van het bouwen. */
export function upgradeCost(type: ItemTypeId): number {
  return Math.ceil(toolCost({ kind: 'item', type }) / 2);
}

/** Wat één wijziging met dit gereedschap kost; 0 = gratis (kijken, draaien, route). */
export function toolCost(tool: Tool): number {
  switch (tool.kind) {
    case 'gras':
    case 'water':
    case 'pad':
      return ENERGIE[tool.kind];
    case 'gum':
      return ENERGIE.weg;
    case 'item':
      return ENERGIE.item[tool.type] ?? ENERGIE.categorie[ITEMS[tool.type].category];
    default:
      return 0;
  }
}
