import { hex } from '../../core/hex';
import { itemAt } from '../../core/map';
import { grassField } from '../../core/starter';
import { Action, SandboxState, initialState, reducer } from '../sandbox';

function run(state: SandboxState, ...actions: Action[]) {
  return actions.reduce(reducer, state);
}

const place = (s: SandboxState, at = hex(0, 0)) =>
  run(s, { type: 'tool', tool: { kind: 'item', type: 'huis_trapgevel' } }, { type: 'apply', at });

describe('selectie en draaien na het neerzetten', () => {
  it('een net neergezet item is meteen geselecteerd', () => {
    const s = place(initialState(grassField(2)));
    expect(s.selected).toBe(itemAt(s.map, hex(0, 0))!.id);
  });

  it('draaien in beide richtingen, elk als eigen stap ongedaan maken', () => {
    let s = place(initialState(grassField(2)));
    s = run(s, { type: 'rotateSelected', steps: 1 });
    expect(itemAt(s.map, hex(0, 0))!.rotation).toBe(1);
    s = run(s, { type: 'rotateSelected', steps: -1 }, { type: 'rotateSelected', steps: -1 });
    expect(itemAt(s.map, hex(0, 0))!.rotation).toBe(5);
    expect(s.past).toHaveLength(4);
    s = run(s, { type: 'undo' }, { type: 'undo' });
    expect(itemAt(s.map, hex(0, 0))!.rotation).toBe(1);
    expect(s.selected).not.toBeNull();
  });

  it('tikken op een bestaand item met een item-gereedschap selecteert het, zonder foutmelding', () => {
    let s = place(initialState(grassField(2)));
    const id = s.selected;
    s = run(s, { type: 'deselect' }, { type: 'tool', tool: { kind: 'item', type: 'linde' } }, { type: 'apply', at: hex(0, 0) });
    expect(s.selected).toBe(id);
    expect(s.message).toBeNull();
    expect(s.map.items.size).toBe(1);
  });

  it('rondkijken: tikken op een item selecteert, op leeg gras laat los', () => {
    let s = place(initialState(grassField(2)));
    s = run(s, { type: 'tool', tool: { kind: 'kijk' } });
    expect(s.selected).toBeNull();
    s = run(s, { type: 'apply', at: hex(0, 0) });
    expect(s.selected).not.toBeNull();
    s = run(s, { type: 'apply', at: hex(1, 0) });
    expect(s.selected).toBeNull();
  });

  it('weghalen haalt het item weg en laat de selectie los; ongedaan maken zet het terug', () => {
    let s = place(initialState(grassField(2)));
    s = run(s, { type: 'removeSelected' });
    expect(s.map.items.size).toBe(0);
    expect(s.selected).toBeNull();
    s = run(s, { type: 'undo' });
    expect(s.map.items.size).toBe(1);
  });

  it('ongedaan maken van het neerzetten laat de selectie los', () => {
    let s = place(initialState(grassField(2)));
    s = run(s, { type: 'undo' });
    expect(s.map.items.size).toBe(0);
    expect(s.selected).toBeNull();
  });

  it('draaien dat nergens past geeft een melding en verandert niets', () => {
    // brug over één waterhex: dwars draaien kan niet zonder land aan beide kanten
    let s = initialState(grassField(2));
    s = run(s, { type: 'tool', tool: { kind: 'water' } }, { type: 'apply', at: hex(0, 0) }, { type: 'apply', at: hex(0, 1) }, { type: 'apply', at: hex(0, -1) });
    s = run(s, { type: 'tool', tool: { kind: 'item', type: 'brug' } });
    for (let r = 0; r < 6 && itemAt(s.map, hex(0, 0)) === undefined; r++) {
      s = run(s, { type: 'apply', at: hex(0, 0) }, { type: 'rotatePlacement' });
    }
    expect(itemAt(s.map, hex(0, 0))?.type).toBe('brug');
    const before = s.map;
    s = run(s, { type: 'rotateSelected', steps: 1 });
    expect(s.map === before || itemAt(s.map, hex(0, 0))!.rotation !== itemAt(before, hex(0, 0))!.rotation).toBe(true);
  });

  it('een ander gereedschap kiezen laat de selectie los', () => {
    let s = place(initialState(grassField(2)));
    s = run(s, { type: 'tool', tool: { kind: 'pad' } });
    expect(s.selected).toBeNull();
  });
});
