/**
 * De dag in het dorp volgt de echte klok. Overdag vissen, kletsen en klussen de bewoners;
 * tot middernacht werken ze door, daarna slapen ze in hun huisje tot de ochtend.
 * Licht: zonsopkomst en -ondergang zoals in Nederland, per seizoen.
 */

/** Tot middernacht wakker; slapen tot 07:00. */
export const WAKE_MINUTE = 7 * 60;

/** Test: een vaste klok (minuut van de dag), bijvoorbeeld via ?klok=23:30. */
let override: number | null = null;
export function setClockOverride(minute: number | null) {
  override = minute;
}

/** Minuut van de dag nu (0..1439). */
export function minuteOfDay(now = new Date()): number {
  return override ?? now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
}

/** Leest "23:30" of "7" als minuut van de dag. */
export function parseClock(text: string | null | undefined): number | null {
  const m = /^(\d{1,2})(?::(\d{2}))?$/.exec((text ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

export function asleep(minute: number): boolean {
  return minute < WAKE_MINUTE;
}

/** Zonsopkomst en -ondergang (minuten) voor Nederland, afgerond per seizoen. */
export function sunTimes(now = new Date()): { rise: number; set: number } {
  const start = new Date(now.getFullYear(), 0, 1).getTime();
  const day = Math.floor((now.getTime() - start) / 86_400_000);
  // daglengte van ~7,7 uur (december) tot ~16,5 uur (juni)
  const length = 12.1 + 4.4 * Math.cos((2 * Math.PI * (day - 172)) / 365);
  // zonnemiddag: 12:40 in de winter, 13:40 met zomertijd
  const summer = now.getTimezoneOffset() < new Date(now.getFullYear(), 0, 1).getTimezoneOffset();
  const noon = (summer ? 13 : 12) * 60 + 40;
  return { rise: noon - (length * 60) / 2, set: noon + (length * 60) / 2 };
}

const TWILIGHT = 60;

/**
 * Hoe donker het is: 0 overdag, 1 midden in de nacht. Een uur schemering rond opkomst en ondergang;
 * `dusk` is de warme gloed vlak rond zonsondergang en -opkomst.
 */
export function darkness(minute: number, sun: { rise: number; set: number }): { night: number; dusk: number } {
  const ramp = (x: number) => Math.min(1, Math.max(0, x));
  const morning = ramp((sun.rise + TWILIGHT / 2 - minute) / TWILIGHT);
  const evening = ramp((minute - (sun.set - TWILIGHT / 2)) / TWILIGHT);
  const night = Math.max(morning, evening);
  const dusk = Math.max(0, 1 - Math.abs(night - 0.4) / 0.4) * (night < 1 ? 1 : 0);
  return { night, dusk };
}
