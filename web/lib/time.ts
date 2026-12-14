/** The app shows and schedules everything in Indian time, wherever the server runs. */
export const TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = 5.5 * 3_600_000;
export const DAY_MS = 86_400_000;

/** The instant of a given hour in India, counted in days from `now`. */
export function indiaTime(now: Date, dayOffset: number, hour: number, minute = 0): Date {
  const local = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(
    Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + dayOffset, hour, minute) - IST_OFFSET_MS,
  );
}

/** YYYY-MM-DD in India. */
export const indiaDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** For datetime-local inputs, which carry no time zone: always read and written as Indian time. */
export const toIndiaInput = (iso: string) => new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 16);
export const fromIndiaInput = (value: string) => new Date(`${value}:00+05:30`).toISOString();

/** How far to move a plan that was approved late, in whole days, so its first time is ahead of now again. */
export const catchUp = (first: number, now: Date) =>
  Number.isFinite(first) && first <= now.getTime() ? Math.floor((now.getTime() - first) / DAY_MS + 1) * DAY_MS : 0;

/** Moves a YYYY-MM-DD day by whole days. */
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);
