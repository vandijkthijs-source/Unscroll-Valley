import AsyncStorage from '@react-native-async-storage/async-storage';

import { validateMap } from '../../core/map';
import { serializeMap } from '../../core/serialize';
import { starterVillage } from '../../core/starter';
import { AUTOSAVE_KEY, listSlots, loadMap, saveMap, slotKey } from '../storage';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

beforeEach(() => AsyncStorage.clear());

describe('opslag op het toestel', () => {
  it('bewaart en herstelt een kaart', async () => {
    const map = starterVillage();
    await saveMap(slotKey(2), map);
    const res = await loadMap(slotKey(2));
    expect(res?.ok).toBe(true);
    if (res?.ok) {
      expect(serializeMap(res.map, new Date(0))).toBe(serializeMap(map, new Date(0)));
      expect(validateMap(res.map)).toEqual([]);
    }
  });

  it('niets opgeslagen geeft null', async () => {
    expect(await loadMap(AUTOSAVE_KEY)).toBeNull();
  });

  it('een kapotte autosave wordt gemeld in plaats van te crashen', async () => {
    await AsyncStorage.setItem(AUTOSAVE_KEY, '{kapot');
    const res = await loadMap(AUTOSAVE_KEY);
    expect(res?.ok).toBe(false);
  });

  it('toont de opslagplekken met datum en inhoud', async () => {
    await saveMap(slotKey(1), starterVillage());
    const slots = await listSlots();
    expect(slots).toHaveLength(3);
    expect(slots[0].savedAt).not.toBeNull();
    expect(slots[0].tiles).toBe(61);
    expect(slots[1].savedAt).toBeNull();
  });
});
