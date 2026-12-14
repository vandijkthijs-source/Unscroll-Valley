import { doomed } from './jobs';
import { isReady, Placed, StadMap, stageOf } from './map';
import type { Progress } from './rest';
import { needsOf } from './needs';

export const stories = {
  supper: 'Teun en Lotte delen hun avondeten bij het vuur.',
  flowers: 'Lotte plant madeliefjes naast haar huis.',
  fish: 'Teun heeft een reus van een vis gevangen!',
  bread: 'De eerste twee broden gaan rond in het dorp.',
  autumn: 'De eerste herfstbladeren kleuren goud.',
  party: 'Tien uur focus erbij! Tijd voor een dorpsfeest.',
  baby: 'Welkom, Pip! Teun en Lotte zijn ouders geworden.',
};
export type Story = keyof typeof stories;
export type Village = Partial<Record<Story, number>>;
export function readVillage(raw: unknown): Village | undefined {
  const life: Village = {};
  if (raw && typeof raw === 'object') for (const key of Object.keys(stories) as Story[]) {
    const n = (raw as Village)[key];
    if (typeof n === 'number' && Number.isSafeInteger(n) && n > 0) life[key] = n;
  }
  return Object.keys(life).length ? life : undefined;
}
export function familyHome(item?: Placed) {
  return item?.type === 'huis_trapgevel' || (item?.type === 'lindenhuisje' && stageOf(item) >= 4);
}
export function villageSites(map: StadMap) {
  const items = [...map.items.values()].filter(i => isReady(i) && !doomed(map, i.id));
  const home = items.find(familyHome) ?? items.find(i => i.type === 'lindenhuisje');
  return { home, fire: items.find(i => i.type === 'kampvuur'),
    bakery: items.find(i => (i.food?.brood ?? 0) >= 2),
    stall: items.find(i => i.type === 'voedsel') };
}
export function autumn(date: Date) {
  return date.getMonth() >= 8 && date.getMonth() <= 10;
}
export function nextStory(p: Progress, map: StadMap, minute: number, date: Date, bigFish: boolean): Story | undefined {
  const v = p.village ?? {};
  const { home, fire, bakery } = villageSites(map);
  if (bigFish) return 'fish';
  if (!v.bread && bakery) return 'bread';
  if (minute < 420) return;
  if (fire && minute >= 1080 && v.supper !== day(date) && bakery) return 'supper';
  if (home && !v.flowers) return 'flowers';
  if (fire && Math.floor(p.totalMinutes / 600) > (v.party ?? 0)) return 'party';
  if (autumn(date) && v.autumn !== date.getFullYear()) return 'autumn';
}
function day(d: Date) {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
export function celebrate(p: Progress, map: StadMap, story: Story, date: Date): Progress {
  const v = p.village ?? {};
  if (p.round || (story === 'baby' && (v.baby || !familyHome(villageSites(map).home)))) return p;
  const stamp = story === 'party' ? Math.floor(p.totalMinutes / 600) :
    story === 'autumn' ? date.getFullYear() : day(date);
  if (story !== 'fish' && v[story] === stamp) return p;
  const next = { ...p, village: { ...v, [story]: stamp } };
  if (story !== 'bread' && story !== 'supper') return next;
  const needs = needsOf(p);
  const dinner = story === 'supper';
  if (dinner && !villageSites(map).bakery) return p;
  return { ...next, needs: { ...needs,
    people: needs.people.map((person, i) => dinner && i > 1 ? person : {
      ...person, fullness: Math.min(100, person.fullness + (dinner ? 30 : 20)),
    }) } };
}
