/**
 * Kaarten bewaren op het toestel (AsyncStorage; op het web localStorage).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

import { StadMap } from '../core/map';
import { LoadResult, SaveFile, deserializeMap, serializeMap } from '../core/serialize';

export const AUTOSAVE_KEY = 'stadje:autosave';
export const SLOT_COUNT = 3;
export const slotKey = (slot: number) => `stadje:plek:${slot}`;

export type SlotInfo = {
  readonly slot: number;
  readonly savedAt: string | null;
  readonly tiles: number;
  readonly items: number;
};

export async function saveMap(key: string, map: StadMap): Promise<void> {
  await AsyncStorage.setItem(key, serializeMap(map));
}

/** null = niets opgeslagen onder deze sleutel. */
export async function loadMap(key: string): Promise<LoadResult | null> {
  const text = await AsyncStorage.getItem(key);
  if (text === null) return null;
  return deserializeMap(text);
}

export async function listSlots(): Promise<SlotInfo[]> {
  const keys = Array.from({ length: SLOT_COUNT }, (_, i) => slotKey(i + 1));
  const pairs = await AsyncStorage.multiGet(keys);
  return pairs.map(([, text], i) => {
    if (!text) return { slot: i + 1, savedAt: null, tiles: 0, items: 0 };
    try {
      const file = JSON.parse(text) as SaveFile;
      return { slot: i + 1, savedAt: file.savedAt ?? null, tiles: file.cells?.length ?? 0, items: file.items?.length ?? 0 };
    } catch {
      return { slot: i + 1, savedAt: null, tiles: 0, items: 0 };
    }
  });
}

export async function clearSlot(key: string): Promise<void> {
  await AsyncStorage.removeItem(key);
}
