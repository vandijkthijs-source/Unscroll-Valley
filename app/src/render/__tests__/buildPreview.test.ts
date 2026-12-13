import { existsSync } from 'fs';
import { join } from 'path';

import { ITEMS } from '../../core/catalog';
import { hex } from '../../core/hex';
import { Placed } from '../../core/map';
import {
  HOLD_SECONDS,
  STEP_SECONDS,
  finalStage,
  previewStage,
  setBuildPreviewClock,
  showsWork,
  stageAt,
  startBuildPreview,
  stopBuildPreview,
} from '../buildPreview';

const huis = (stage: number): Placed => ({ id: 'i1', type: 'lindenhuisje', anchor: hex(0, 0), rotation: 0, stage });

describe('bekijk bouwen', () => {
  afterEach(() => stopBuildPreview());

  it('loopt fase voor fase op tot het eind, houdt dat even vast en stopt dan', () => {
    expect(stageAt(0, 4)).toBe(0);
    expect(stageAt(STEP_SECONDS * 1.5, 4)).toBe(1);
    expect(stageAt(STEP_SECONDS * 3.9, 4)).toBe(3);
    expect(stageAt(STEP_SECONDS * 4 + HOLD_SECONDS / 2, 4)).toBe(4);
    expect(stageAt(STEP_SECONDS * 4 + HOLD_SECONDS + 0.01, 4)).toBeNull();
  });

  it('speelt tot "af", of tot de huidige fase als het al verder is', () => {
    expect(finalStage(huis(0))).toBe(4);
    expect(finalStage(huis(6))).toBe(6);
  });

  it('geldt alleen voor het gekozen item en laat de kaart ongemoeid', () => {
    let now = 100;
    setBuildPreviewClock(() => now);
    const item = huis(6);
    startBuildPreview(item);
    expect(previewStage('i1')).toBe(0);
    expect(previewStage('i2')).toBeNull();
    now += STEP_SECONDS * 2.2;
    expect(previewStage('i1')).toBe(2);
    expect(item.stage).toBe(6);
    stopBuildPreview();
    expect(previewStage('i1')).toBeNull();
  });

  it('bewoners werken tijdens het afspelen tot het af is, en anders alleen in de werkfase', () => {
    expect([0, 1, 2, 3, 4].map((s) => showsWork(huis(0), s, true))).toEqual([true, true, true, true, false]);
    expect([0, 1, 2, 3, 4].map((s) => showsWork(huis(s), s, false))).toEqual([false, false, true, false, false]);
  });

  it.each(['lindenhuisje', 'brug'] as const)('%s: elk fasemodel en de werklus zijn geëxporteerd', (type) => {
    const d = ITEMS[type];
    for (const m of [...d.stages!.map((s) => s.model), d.work!.model, d.model]) {
      expect(existsSync(join(__dirname, '../../../assets/models', `${m}.glb`))).toBe(true);
    }
  });
});
