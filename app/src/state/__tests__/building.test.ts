import { beds } from '../../core/needs';
import { deserializeMap, serializeMap } from '../../core/serialize';
import { villagers } from '../../core/tasks';
import { toolCost } from '../energy';
import { hex } from '../../core/hex';
import { placeItem } from '../../core/map';
import { field, okMap } from '../../core/__tests__/helpers';
import { nextSite, underConstruction, upgradable, nextUpgrade } from '../building';
import { initialState, reducer } from '../sandbox';

describe('bouwen in het spel', () => {
  it('een nieuw huis is een bouwplek; elke bouwstap brengt het een fase verder tot het af is', () => {
    let s = reducer(initialState(field(2)), { type: 'tool', tool: { kind: 'item', type: 'lindenhuisje' } });
    s = reducer(s, { type: 'apply', at: hex(1, 0) });
    const site = nextSite(s.map)!;
    expect(site.stage).toBe(0);
    for (let i = 0; i < 4; i++) s = reducer(s, { type: 'buildStep', id: site.id });
    const house = s.map.items.get(site.id)!;
    expect(house.stage).toBe(4);
    expect(underConstruction(house)).toBe(false);
    expect(upgradable(house)).toBe(true);
    expect(nextSite(s.map)).toBeUndefined();
    // ongedaan maken haalt het hele huis weg, niet een fase
    expect(reducer(s, { type: 'undo' }).map.items.size).toBe(0);
  });

  it('uitbouwen: via de verbouwing naar uitgebouwd', () => {
    const map = okMap(placeItem(field(2), 'lindenhuisje', hex(0, 0), 0, 5));
    const item = [...map.items.values()][0];
    expect(underConstruction(item)).toBe(true);
    expect(underConstruction({ ...item, stage: 6 })).toBe(false);
    expect(upgradable({ ...item, stage: 6 })).toBe(true);
  });
});

it('de Sprokkelhut biedt direct plaats aan één extra bewoner', () => {
  const tool = { kind: 'item', type: 'sprokkelhut' } as const;
  expect(toolCost(tool)).toBe(5 * 60);
  const start = reducer(initialState(field(2)), { type: 'tool', tool });
  const built = reducer(start, { type: 'apply', at: hex(0, 0) });
  expect(nextSite(built.map)).toBeUndefined();
  expect(villagers(built.map)).toBe(villagers(start.map) + 1);
  expect(villagers(reducer(built, { type: 'undo' }).map)).toBe(villagers(start.map));
});

it('bouwt de houten hut op dezelfde plek uit tot vier bedden, ook na opslaan', () => {
  const base = okMap(placeItem(field(3), 'sprokkelhut', hex(1, 0), 3));
  const wood = okMap(placeItem(base, 'houtstapel', hex(0, 1)));
  const map = okMap(placeItem(wood, 'steenstapel', hex(-1, 0)));
  const hut = [...map.items.values()][0];
  const id = hut.id;
  let state: ReturnType<typeof initialState> = { ...initialState(map), selected: id };
  for (const [index, price] of [300, 300, 420].entries()) {
    const next = nextUpgrade(state.map.items.get(id)!)!;
    expect(next.cost).toBe(price);
    const before = state.map;
    state = reducer(state, { type: 'upgrade', target: next.type, id });
    if (nextSite(state.map)) state = reducer(state, { type: 'buildStep', id });
    expect(reducer(state, { type: 'undo' }).map).toBe(before);
    expect(state.map.items.get(id)).toMatchObject({ anchor: hut.anchor, rotation: 3 });
    expect(beds(state.map)).toBe(index + 2);
    const saved = deserializeMap(serializeMap(state.map));
    expect(saved.ok && beds(saved.map)).toBe(index + 2);
  }
  expect(state.map.items.get(id)?.type).toBe('huis_trapgevel');
  expect(nextUpgrade(state.map.items.get(id)!)).toBeUndefined();
});

it.each(['sprokkelhut', 'lindenhuisje'] as const)('%s vereist beide stapels voor een upgrade', type => {
  const base = okMap(placeItem(field(3), type, hex(0, 0)));
  const house = [...base.items.values()][0];
  const action = { type: 'upgrade', id: house.id, target: nextUpgrade(house)!.type } as const;
  const upgrade = (map: typeof base) => reducer({ ...initialState(map), selected: house.id }, action);
  const wood = okMap(placeItem(base, 'houtstapel', hex(1, 0)));
  const stone = okMap(placeItem(base, 'steenstapel', hex(-1, 0)));
  for (const map of [base, wood, stone]) {
    expect(upgrade(map).map).toBe(map);
    expect(upgrade(map).past).toHaveLength(0);
  }
  const both = okMap(placeItem(wood, 'steenstapel', hex(-1, 0)));
  const saved = deserializeMap(serializeMap(both));
  if (!saved.ok) throw new Error(saved.error);
  const upgraded = upgrade(saved.map);
  expect(upgraded.map.items.get(house.id)).not.toEqual(house);
  expect(upgraded.map.items.size).toBe(3);
  const removal = { ...both, jobs: [{ kind: 'weg' as const, at: hex(-1, 0) }] };
  expect(upgrade(removal).map).toBe(removal);
});
