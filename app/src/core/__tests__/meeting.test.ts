import { forestCamp, grassField } from '../starter';
import { hex, neighbor } from '../hex';
import { itemAt, placeItem, setTerrain, WATER } from '../map';
import { meetingRoutes } from '../meeting';
import { okMap } from './helpers';

const center = hex(0, 0);
it('laat het duo vanuit het vuur samenkomen en zonder pad teruglopen', () => {
  const map = forestCamp();
  const routes = meetingRoutes(map, [center, center], 'Praat')!;
  const goal = routes[0].at(-1)!;
  expect(itemAt(map, goal)).toBeUndefined();
  expect(routes[1].at(-1)).toEqual(goal);
  expect(meetingRoutes(map, [goal, goal], 'Kampvuur')).toEqual([[goal, center], [goal, center]]);
});

it('steekt de rivier alleen over via de brug', () => {
  let map = grassField(3);
  for (let r = -3; r <= 3; r++) map = okMap(setTerrain(map, hex(0, r), WATER));
  const a = hex(-1, 0), b = hex(1, 0);
  expect(meetingRoutes(map, [a, b], 'Praat')).toBeNull();
  map = okMap(placeItem(map, 'brug', center, 0));
  expect(meetingRoutes(map, [a, b], 'Praat')!.flat()).toContainEqual(center);
  expect(meetingRoutes(map, [a, b], 'Kampvuur')).toBeNull();
});

it('loopt om bomen en zitstammen heen', () => {
  let map = okMap(placeItem(grassField(3), 'kampvuur', center, 0));
  map = okMap(placeItem(map, 'els', neighbor(center, 0), 0));
  for (const path of meetingRoutes(map, [neighbor(center, 1), neighbor(center, 4)], 'Kampvuur')!) {
    expect(path.length).toBeGreaterThan(2);
    expect(path).not.toContainEqual(neighbor(center, 0));
  }
});
