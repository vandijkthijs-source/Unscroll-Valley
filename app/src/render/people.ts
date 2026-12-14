/**
 * Waar de bewoners nu staan, zodat je ze kunt aantikken, en wie er geselecteerd is.
 * De lopende figuren (render/Walkers.tsx) schrijven hun plek hier elk beeld bij;
 * de aanraaklaag zoekt hier de dichtstbijzijnde bewoner onder je vinger.
 */
import * as THREE from 'three';

import type { CameraController } from './camera';

/** Bewonernummer (1, 2, …) → voeten in de wereld; alleen wie zichtbaar is. */
const spots = new Map<number, THREE.Vector3>();

export function setPersonSpot(id: number, at: THREE.Vector3 | null) {
  if (at) spots.set(id, at);
  else spots.delete(id);
}

/** Hoogte van het midden van een bewoner, en hoe ver (in beeld) een tik ernaast nog telt. */
const BODY = 0.16;
const REACH = 0.13;

/** De bewoner onder dit schermpunt, of null. */
export function personAt(camera: CameraController, x: number, y: number): number | null {
  let best: number | null = null;
  let bestDistance = Math.max(18, camera.zoom * REACH);
  for (const [id, at] of spots) {
    for (const h of [0.05, BODY, 0.28]) {
      const p = camera.project(at.x, -at.z, at.y + h);
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDistance) {
        bestDistance = d;
        best = id;
      }
    }
  }
  return best;
}

let selected: number | null = null;
const listeners = new Set<() => void>();

export function selectPerson(id: number | null) {
  if (selected === id) return;
  selected = id;
  for (const fn of listeners) fn();
}

export function selectedPerson(): number | null {
  return selected;
}

export function subscribePerson(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function personAnchor(camera: CameraController, id: number, height = 0.39) {
  const at = spots.get(id);
  return at ? camera.project(at.x, -at.z, at.y + height) : null;
}
