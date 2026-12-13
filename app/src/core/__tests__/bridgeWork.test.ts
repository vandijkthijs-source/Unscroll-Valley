import { DIRS, hex } from '../hex';
import { WATER, abutmentsOf, itemAt, placeItem, setTerrain } from '../map';
import { bridgeWorkSide, meetingRoutes } from '../meeting';
import { grassField } from '../starter';
import { okMap } from './helpers';

const center = hex(0, 0);
function river(stage = 2) {
  let map = grassField(4);
  for (let r = -4; r <= 4; r++) map = okMap(setTerrain(map, hex(0, r), WATER));
  return okMap(placeItem(map, 'brug', center, 0, stage));
}

it.each(DIRS)('draait de werkplek mee in brugrichting %i', direction => {
  const map = okMap(placeItem(okMap(setTerrain(grassField(3), center, WATER)), 'brug', center, direction, 2));
  const bridge = itemAt(map, center)!;
  const [a, b] = abutmentsOf(bridge);
  expect(bridgeWorkSide(map, bridge, [a, a])).toBe(0);
  expect(bridgeWorkSide(map, bridge, [b, b])).toBe(1);
});

it('gebruikt geen onvoltooide brug of de doelbrug van een terugblik', () => {
  const starts: [typeof center, typeof center] = [hex(1, 0), hex(-1, 0)];
  for (const stage of [0, 1, 2, 3, 4]) {
    const map = river(stage);
    expect(bridgeWorkSide(map, itemAt(map, center)!, starts)).toBeNull();
    if (stage < 4) expect(meetingRoutes(map, starts, 'Praat')).toBeNull();
  }
});

it('kan via een tweede voltooide brug op dezelfde oever komen', () => {
  const map = okMap(placeItem(river(), 'brug', hex(0, 2), 0, 4));
  const bridge = itemAt(map, center)!;
  expect(bridgeWorkSide(map, bridge, [hex(-1, 2), hex(1, 0)])).toBe(0);
  expect(bridgeWorkSide(map, bridge, [hex(1, 2), hex(-1, 0)])).toBe(1);
});
