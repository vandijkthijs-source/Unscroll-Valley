import { TREES } from '../../core/forest';
import { hex } from '../../core/hex';
import { itemAt } from '../../core/map';
import { grassField } from '../../core/starter';
import { initialState, reducer } from '../sandbox';

it.each(TREES)('plant %s één keer en houdt dezelfde boom na de animatie', type => {
  const at = hex(1, 0);
  const tool = reducer(initialState(grassField(2)), { type: 'tool', tool: { kind: 'item', type } });
  const start = reducer(tool, { type: 'apply', at });
  expect(start.planting).toMatchObject({ anchor: at, type });
  const done = reducer(start, { type: 'plantingDone' });
  expect(done.planting).toBeUndefined();
  expect(done.map).toBe(start.map);
  expect(itemAt(done.map, at)?.type).toBe(type);
  expect(reducer(done, { type: 'apply', at }).planting).toBeUndefined();
  const back = reducer(start, { type: 'undo' });
  expect(back.planting).toBeUndefined();
  expect(itemAt(back.map, at)).toBeUndefined();
  expect(reducer(back, { type: 'redo' }).planting).toBeUndefined();
});
