/**
 * Wie werkt waar. Tijdens het rusten lopen de bewoners zelf naar hun taak (render/Walkers.tsx);
 * pas als ze er zijn neemt de werkanimatie van het gebouw het over. Zo verschijnen er geen
 * extra mensen. In het bouwlab (niet beheerd) tonen gebouwen hun werkploeg zoals voorheen.
 */
import { Hex } from '../core/hex';

export type WorkTarget = {
  /** Verandert als de ploeg een nieuwe taak krijgt. */
  readonly key: string;
  /** De tegel van de taak. */
  readonly site: Hex;
  /** De bouwplek op de kaart, als die er is: daar speelt de werkanimatie. */
  readonly item?: string;
};

let managed = false;
let crewAt: string | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

export function setWorkManaged(on: boolean) {
  if (managed === on) return;
  managed = on;
  notify();
}

let arrived: string | null = null;

/** De ploeg staat bij de taak met deze sleutel (ook zonder bouwanimatie, zoals bij een klus). */
export function setArrived(key: string | null) {
  arrived = key;
}

export function arrivedAt(key: string | undefined): boolean {
  return !!key && arrived === key;
}

/** De ploeg is aangekomen bij deze bouwplek (of weg: null). */
export function setCrewAt(id: string | null) {
  if (crewAt === id) return;
  crewAt = id;
  notify();
}

export function subscribeWork(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 'vrij': bouwlab, gebouwen tonen hun ploeg zelf. 'hier': de bewoners werken hier nu. 'weg': niemand. */
export function crewState(id: string | undefined): 'vrij' | 'hier' | 'weg' {
  if (!managed) return 'vrij';
  return id && id === crewAt ? 'hier' : 'weg';
}
