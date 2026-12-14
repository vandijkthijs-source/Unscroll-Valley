import { villagers } from '../../core/tasks';
import { toolCost } from '../energy';
import { hex } from '../../core/hex';
import { placeItem } from '../../core/map';
import { field, okMap } from '../../core/__tests__/helpers';
import { nextSite, underConstruction, upgradable } from '../building';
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
    expect(upgradable({ ...item, stage: 6 })).toBe(false);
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
