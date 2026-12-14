import { asleep, darkness, parseClock, sunTimes } from '../day';

describe('dag en nacht', () => {
  it('slapen van middernacht tot zeven uur', () => {
    expect(asleep(parseClock('23:59')!)).toBe(false);
    expect(asleep(parseClock('0:10')!)).toBe(true);
    expect(asleep(parseClock('7')!)).toBe(false);
    expect(parseClock('25:00')).toBeNull();
  });

  it('in december is het om 17:30 donker en om 12:00 licht', () => {
    const sun = sunTimes(new Date(2026, 11, 14, 12));
    expect(sun.rise).toBeGreaterThan(8 * 60);
    expect(sun.set).toBeLessThan(17 * 60);
    expect(darkness(12 * 60, sun).night).toBe(0);
    expect(darkness(17.5 * 60, sun).night).toBe(1);
    expect(darkness(sun.set, sun).dusk).toBeGreaterThan(0);
  });

  it('in juni is het om 21:00 nog licht', () => {
    const sun = sunTimes(new Date(2026, 5, 21, 12));
    expect(darkness(21 * 60, sun).night).toBeLessThan(0.3);
  });
});
