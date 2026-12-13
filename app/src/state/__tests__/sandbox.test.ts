import { hex } from '../../core/hex';
import { cellAt, itemAt } from '../../core/map';
import { grassField, starterVillage } from '../../core/starter';
import { SandboxState, initialState, reducer, Action } from '../sandbox';

function run(state: SandboxState, ...actions: Action[]) {
  return actions.reduce(reducer, state);
}

describe('sandbox', () => {
  it('een penseelstreek over veel hexen is één stap ongedaan maken', () => {
    let s = initialState(grassField(3));
    s = run(
      s,
      { type: 'tool', tool: { kind: 'pad' } },
      { type: 'strokeStart' },
      { type: 'apply', at: hex(0, 0) },
      { type: 'apply', at: hex(1, 0) },
      { type: 'apply', at: hex(2, 0) },
      { type: 'strokeEnd' },
    );
    expect(s.past).toHaveLength(1);
    expect(cellAt(s.map, hex(2, 0))?.path).toBe(true);
    s = reducer(s, { type: 'undo' });
    expect(cellAt(s.map, hex(0, 0))?.path).toBe(false);
    s = reducer(s, { type: 'redo' });
    expect(cellAt(s.map, hex(1, 0))?.path).toBe(true);
  });

  it('losse tikken zijn elk een eigen stap', () => {
    let s = initialState(grassField(2));
    s = run(s, { type: 'tool', tool: { kind: 'item', type: 'linde' } });
    s = run(s, { type: 'apply', at: hex(0, 0) }, { type: 'apply', at: hex(1, 0) });
    expect(s.past).toHaveLength(2);
  });

  it('een fout geeft een melding en verandert de kaart niet', () => {
    let s = initialState(grassField(1));
    s = run(s, { type: 'tool', tool: { kind: 'item', type: 'brug' } }, { type: 'apply', at: hex(0, 0) });
    expect(s.message?.kind).toBe('fout');
    expect(s.past).toHaveLength(0);
  });

  it('tijdens een streek alleen de eerste fout melden', () => {
    let s = initialState(grassField(1));
    s = run(s, { type: 'tool', tool: { kind: 'item', type: 'linde' } }, { type: 'apply', at: hex(0, 0) });
    s = run(s, { type: 'tool', tool: { kind: 'water' } }, { type: 'strokeStart' }, { type: 'apply', at: hex(0, 0) });
    const first = s.message;
    s = reducer(s, { type: 'apply', at: hex(0, 0) });
    expect(s.message).toBe(first);
  });

  it('pad schilderen op lege plekken legt eerst gras neer', () => {
    let s = initialState(grassField(0));
    s = run(s, { type: 'tool', tool: { kind: 'pad' } }, { type: 'apply', at: hex(5, 5) });
    expect(cellAt(s.map, hex(5, 5))).toEqual({ terrain: expect.objectContaining({ kind: 'gras' }), path: true });
  });

  it('item draaien met de draaitool en met de plaatsingsdraaiing', () => {
    let s = initialState(grassField(2));
    s = run(
      s,
      { type: 'rotatePlacement' },
      { type: 'rotatePlacement' },
      { type: 'tool', tool: { kind: 'item', type: 'bakkerij' } },
      { type: 'apply', at: hex(0, 0) },
    );
    expect(itemAt(s.map, hex(0, 0))?.rotation).toBe(2);
    s = run(s, { type: 'tool', tool: { kind: 'draai' } }, { type: 'apply', at: hex(0, 0) });
    expect(itemAt(s.map, hex(0, 0))?.rotation).toBe(3);
  });

  it('wandelroute tonen tussen twee gebouwen', () => {
    let s = initialState(starterVillage());
    s = run(
      s,
      { type: 'tool', tool: { kind: 'route' } },
      { type: 'apply', at: hex(-3, -1) },
      { type: 'apply', at: hex(1, -2) },
    );
    expect(s.route).toHaveLength(9);
    expect(s.past).toHaveLength(0); // routes veranderen de kaart niet
  });

  it('kaart vervangen (laden) kan ongedaan worden', () => {
    const before = grassField(1);
    let s = initialState(before);
    s = reducer(s, { type: 'replaceMap', map: starterVillage(), note: 'Geladen' });
    expect(s.message?.text).toBe('Geladen');
    s = reducer(s, { type: 'undo' });
    expect(s.map).toBe(before);
  });
});
