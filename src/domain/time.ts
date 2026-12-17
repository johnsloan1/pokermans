/**
 * The game runs on US Central time, whatever time zone a device is set to:
 * the day rolls over at midnight in Chicago, and dates and times are shown
 * as they are there. Shared by the app and the Worker.
 */
export const GAME_TIME_ZONE = 'America/Chicago';

const parts = (d: Date): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-US', { timeZone: GAME_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d)) out[p.type] = p.value;
  return out;
};

/** The game's calendar day, YYYY-MM-DD, in Central time. */
export function gameDay(d: Date = new Date()): string {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}`;
}

/** The game's month, YYYY-MM, in Central time. */
export function gameMonth(d: Date = new Date()): string {
  return gameDay(d).slice(0, 7);
}

/** Central wall-clock time as a datetime-local value, YYYY-MM-DDTHH:MM. */
export function toGameInput(d: Date): string {
  const p = parts(d);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** Minutes Central time is ahead of UTC at this moment (negative: -360 or -300). */
function offsetMinutes(d: Date): number {
  const p = parts(d);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60_000);
}

/** A Central wall-clock time (YYYY-MM-DDTHH:MM, as datetime-local gives it) as a real moment. */
export function fromGameInput(value: string): Date {
  const [date, time = '00:00'] = value.split('T');
  const [y, mo, da] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  const guess = Date.UTC(y, mo - 1, da, h, mi);
  let t = guess - offsetMinutes(new Date(guess)) * 60_000;
  t = guess - offsetMinutes(new Date(t)) * 60_000; // settle near a daylight-saving switch
  return new Date(t);
}

/** A moment shown as a date in Central time. */
export function showDate(when: string | number | Date, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Date(when).toLocaleDateString(undefined, { ...opts, timeZone: GAME_TIME_ZONE });
}

/** A moment shown as a time of day in Central time. */
export function showTime(when: string | number | Date, opts: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }): string {
  return new Date(when).toLocaleTimeString(undefined, { ...opts, timeZone: GAME_TIME_ZONE });
}

/** A moment shown as date and time in Central time. */
export function showDateTime(when: string | number | Date): string {
  return new Date(when).toLocaleString(undefined, { timeZone: GAME_TIME_ZONE });
}

/** A calendar day (YYYY-MM-DD, e.g. a test date) shown as a date, the same day on every device. */
export function showDay(ymd: string, opts: Intl.DateTimeFormatOptions = {}): string {
  return new Date(`${ymd}T12:00:00Z`).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
}
