import { existsSync } from 'fs';
import { join } from 'path';

import { isTree } from '../../core/forest';
import { ITEM_TYPE_IDS, ITEMS } from '../../core/catalog';
import { hex } from '../../core/hex';
import { Placed } from '../../core/map';
import {
  activeAssemblies,
  finishAssembly,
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

describe('opbouw zonder vaste fasemodellen', () => {
  afterEach(() => activeAssemblies().forEach(finishAssembly));

  it.each(ITEM_TYPE_IDS.filter(type => !isTree(type) && !ITEMS[type].work))(
    '%s speelt opnieuw zonder opgeslagen fases te wijzigen', type => {
      const item = Object.freeze({ ...huis(0), type, stage: (ITEMS[type].stages?.length ?? 1) - 1 });
      startBuildPreview(item);
      const first = activeAssemblies().get(item.id)!;
      expect(first).toEqual(item);
      expect(previewStage(item.id)).toBeNull();
      startBuildPreview(item);
      finishAssembly(first);
      const second = activeAssemblies().get(item.id)!;
      expect(second).toEqual(item);
      finishAssembly(second);
      expect(activeAssemblies().size).toBe(0);
    });

  it('laat twee bouwplekken onafhankelijk van elkaar afronden', () => {
    startBuildPreview({ ...huis(0), type: 'molen' });
    startBuildPreview({ ...huis(0), id: 'i2', type: 'voedsel' });
    finishAssembly(activeAssemblies().get('i1')!);
    expect([...activeAssemblies().keys()]).toEqual(['i2']);
  });
});
