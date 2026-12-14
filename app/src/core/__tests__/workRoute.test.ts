import { hex, hexKey, neighbors } from '../hex';
import { placeItem } from '../map';
import { workRoutes } from '../workRoute';
import { field, okMap } from './helpers';

it('loopt naar een vrije tegel naast de taak, vanaf het kampvuur', () => {
  let map = okMap(placeItem(field(3), 'kampvuur', hex(0, 0)));
  map = okMap(placeItem(map, 'linde', hex(3, -1)));
  const routes = workRoutes(map, [hex(0, 0), hex(0, 0)], hex(3, -1))!;
  expect(routes).toHaveLength(2);
  const end = routes[0][routes[0].length - 1];
  expect(neighbors(hex(3, -1)).map(hexKey)).toContain(hexKey(end));
  expect(routes[0][0]).toEqual(hex(0, 0));
});

it('geen route als er niets vrij is om naast te staan', () => {
  const map = okMap(placeItem(field(0), 'kampvuur', hex(0, 0)));
  expect(workRoutes(map, [hex(0, 0), hex(0, 0)], hex(5, 0))).toBeNull();
});
