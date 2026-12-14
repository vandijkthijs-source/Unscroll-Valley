import { hex } from '../hex';
import { itemAt, placeItem } from '../map';
import { emptyFood, storeFood } from '../fishing';
import { START_PROGRESS, deserializeProgress, serializeProgress, settle, startRound } from '../rest';
import { celebrate, nextStory, villageSites } from '../village';
import { initialState, reducer } from '../../state/sandbox';
import { field, okMap } from './helpers';

const date = new Date(2026, 6, 12);
const camp = okMap(placeItem(field(5), 'kampvuur', hex(0, 0)));
const house = (stage: number) => okMap(placeItem(camp, 'lindenhuisje', hex(-2, 0), 0, stage));
const start = START_PROGRESS;

it('biedt één baby aan na de eerste huisupgrade en bewaart het gezin na een ronde', () => {
  for (const stage of [0, 3]) expect(celebrate(start, house(stage), 'baby', date)).toBe(start);
  const map = house(4);
  const family = celebrate(start, map, 'baby', date);
  expect(family.village?.baby).toBeTruthy();
  expect(celebrate(family, map, 'baby', date)).toBe(family);
  const after = settle(startRound(family, 0, 60, 1), map, 90000);
  expect(after.progress.needs?.people).toHaveLength(2);
  expect(after.settled).toBe(true);
  expect(deserializeProgress(serializeProgress(after.progress)).village).toEqual(family.village);
});

it('deelt eenmaal per avond twee porties en plant bloemen bij het huis', () => {
  expect(nextStory(start, camp, 1080, date, false)).toBeUndefined();
  const map = okMap(placeItem(camp, 'voedsel', hex(2, 0)));
  const stocked = storeFood(map, itemAt(map, hex(2, 0))!.id, { ...emptyFood, brood: 2 });
  const first = celebrate(start, stocked, 'bread', date);
  expect(nextStory(first, stocked, 1080, date, false)).toBe('supper');
  const meal = celebrate(first, stocked, 'supper', date);
  expect(meal.needs?.people).toHaveLength(2);
  expect(nextStory(meal, stocked, 1100, date, false)).toBeUndefined();
  expect(nextStory(meal, house(4), 1100, date, false)).toBe('flowers');
});

it('viert elke tien uur', () => {
  const ten = { ...start, totalMinutes: 600 };
  expect(nextStory(ten, camp, 600, date, false)).toBe('party');
  const party = celebrate(ten, camp, 'party', date);
  expect(nextStory(party, camp, 600, date, false)).toBeUndefined();
  expect(nextStory({ ...party, totalMinutes: 1200 }, camp, 600, date, false)).toBe('party');
});

it('toont herfst, grote vangst en het uitdelen van de eerste broden', () => {
  expect(nextStory(start, camp, 600, new Date(2026, 9, 2), false)).toBe('autumn');
  const map = okMap(placeItem(camp, 'voedsel', hex(2, 0)));
  expect(nextStory(start, map, 600, date, true)).toBe('fish');
  const id = itemAt(map, hex(2, 0))!.id;
  const full = storeFood(map, id, { ...emptyFood, brood: 2 });
  expect(nextStory(start, full, 600, date, false)).toBe('bread');
  const shared = reducer(initialState(full), { type: 'shareBread', id });
  expect(villageSites(shared.map).stall?.food?.brood).toBe(0);
  expect(nextStory(celebrate(start, full, 'bread', date), full, 600, date, false)).toBeUndefined();
});
