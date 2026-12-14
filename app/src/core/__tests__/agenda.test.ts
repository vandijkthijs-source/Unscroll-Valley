import { campMoment, describeOrder, outing, planTime } from '../agenda';

it('geeft ruimte voor stilte en een kwart minuut samen of alleen', () => {
  expect(planTime(1000, false)).toEqual({ momentAt: 46000, workAt: 61000 });
  expect(planTime(1000, true)).toEqual({ momentAt: 76000, workAt: 91000 });
  expect([0,1,2,3].map(campMoment)).toEqual(['samen','teun','samen','lotte']);
});

it('wisselt de vissers af en houdt rekening met de laatste plek in de kist', () => {
  const jobs = [{ order: 'Vissen' as const, id: 'kraam' }];
  const trips = [0,1,2,3].map(i => outing(jobs, i, i, 8)!);
  expect(trips.map(t => describeOrder(t).who)).toEqual(['Teun','Teun & Lotte','Lotte','Teun & Lotte']);
  expect(outing(jobs, 1, 1, 1)?.solo).toBe(2);
  expect(outing([], 0, 0, 0)).toBeUndefined();
  expect(outing([{ order: 'Bakken', id: 'molen' }], 1, 2, 1)?.solo).toBeUndefined();
});
