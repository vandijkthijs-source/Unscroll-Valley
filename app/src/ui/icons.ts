// Pictogrammen gerenderd door tools/render_icons.py.
import { ItemTypeId } from '../core/catalog';

export const ITEM_ICONS: Record<ItemTypeId, number> = {
  sprokkelhut: require('../../assets/icons/sprokkelhut.png'),
  vistent: require('../../assets/icons/vistent.png'),
  voedsel: require('../../assets/icons/voedsel.png'),
  huis_trapgevel: require('../../assets/icons/huis_trapgevel.png'),
  bakkerij: require('../../assets/icons/bakkerij.png'),
  molen: require('../../assets/icons/molen.png'),
  brug: require('../../assets/icons/brug.png'),
  zomereik: require('../../assets/icons/zomereik.png'),
  els: require('../../assets/icons/els.png'),
  linde: require('../../assets/icons/linde.png'),
  jonge_eik: require('../../assets/icons/jonge_eik.png'),
  jonge_linde: require('../../assets/icons/jonge_linde.png'),
  struweel_els: require('../../assets/icons/struweel_els.png'),
  struweel_linde: require('../../assets/icons/struweel_linde.png'),
  zwerfkeien: require('../../assets/icons/zwerfkeien.png'),
  veldbloemen: require('../../assets/icons/veldbloemen.png'),
  graanakker: require('../../assets/icons/graanakker.png'),
  kampvuur: require('../../assets/icons/kampvuur.png'),
  lindenhuisje: require('../../assets/icons/lindenhuisje.png'),
  steenstapel: require('../../assets/icons/steenstapel.png'),
  houtstapel: require('../../assets/icons/houtstapel.png'),
};

export const TERRAIN_ICONS = {
  gras: require('../../assets/icons/gras.png'),
  water: require('../../assets/icons/water.png'),
  pad: require('../../assets/icons/pad.png'),
} as const;
