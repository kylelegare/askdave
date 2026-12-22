import { HOUR, HOURS } from "./config.ts";

/** Working-hours arithmetic in a person's own time zone. Safe across clock changes. */

interface Local {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function format(tz: string): Intl.DateTimeFormat {
  let f = formats.get(tz);
  if (!f) {
    const make = (timeZone: string) =>
      new Intl.DateTimeFormat("en-US", {
        timeZone,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
      });
    try {
      f = make(tz);
    } catch {
      f = make("UTC");
    }
    formats.set(tz, f);
  }
  return f;
}

export function localTime(at: number, tz: string): Local {
  const get: Record<string, number> = {};
  for (const part of format(tz).formatToParts(at)) get[part.type] = Number(part.value);
  const { year, month, day, hour, minute, second } = get as unknown as Local;
  return { year, month, day, hour, minute, second, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
}

/** The moment a local wall-clock hour happens, on the local day `addDays` after `at`. */
function atLocalHour(at: number, tz: string, addDays: number, hour: number): number {
  const l = localTime(at, tz);
  const wall = Date.UTC(l.year, l.month - 1, l.day + addDays, hour);
  let guess = wall;
  for (let i = 0; i < 3; i++) {
    const g = localTime(guess, tz);
    guess += wall - Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute, g.second);
  }
  return guess;
}

/** True for a day the company is closed. Days look like 2026-12-25. */
export type Closed = (day: string) => boolean;
const never: Closed = () => false;

const DAY_SHAPE = /^(?:\d{4}-)?(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;

/** "12-25" is every year. "2026-12-24" is once. "2026-12-24 to 2027-01-01" is a run of days. */
export function isClosedEntry(entry: string): boolean {
  const [from, to, more] = entry.split(" to ");
  if (!from || !DAY_SHAPE.test(from) || more !== undefined) return false;
  return to === undefined || (DAY_SHAPE.test(to) && from.length === 10 && to.length === 10 && from <= to);
}

export function closedOn(entries: readonly string[]): Closed {
  return (day) =>
    entries.some((entry) => {
      const [from, to] = entry.split(" to ") as [string, string?];
      return to ? day >= from && day <= to : from.length === 5 ? day.endsWith(from) : day === from;
    });
}

export function isWorkingTime(at: number, tz: string, closed: Closed = never): boolean {
  const l = localTime(at, tz);
  return l.weekday >= 1 && l.weekday <= 5 && l.hour >= HOURS.start && l.hour < HOURS.end && !closed(localDay(at, tz));
}

/** `at` if it's already working time, otherwise the next working morning. */
export function nextWorkingTime(at: number, tz: string, closed: Closed = never): number {
  if (isWorkingTime(at, tz, closed)) return at;
  for (let d = 0; d < 60; d++) {
    const open = atLocalHour(at, tz, d, HOURS.start);
    if (open > at && isWorkingTime(open, tz, closed)) return open;
  }
  return at + 24 * HOUR;
}

export function addWorkingHours(from: number, hours: number, tz: string, closed: Closed = never): number {
  let left = hours * HOUR;
  let at = nextWorkingTime(from, tz, closed);
  for (let i = 0; i < 60; i++) {
    const close = atLocalHour(at, tz, 0, HOURS.end);
    if (at + left <= close) return at + left;
    left -= close - at;
    at = nextWorkingTime(close, tz, closed);
  }
  return at;
}

/** The person's calendar day, used for daily limits. */
export function localDay(at: number, tz: string): string {
  const l = localTime(at, tz);
  return `${l.year}-${String(l.month).padStart(2, "0")}-${String(l.day).padStart(2, "0")}`;
}

function daysApart(from: number, to: number, tz: string): number {
  return Math.round((Date.parse(localDay(to, tz)) - Date.parse(localDay(from, tz))) / (24 * HOUR));
}

/** "at 9am tomorrow", "at 9am on Monday" */
export function sayWhen(at: number, now: number, tz: string): string {
  const time = clock(at, tz);
  const days = daysApart(now, at, tz);
  if (days <= 0) return `at ${time}`;
  if (days === 1) return `at ${time} tomorrow`;
  return `at ${time} on ${weekday(at, tz)}`;
}

export function clock(at: number, tz: string): string {
  const l = localTime(at, tz);
  const minute = l.minute ? `:${String(l.minute).padStart(2, "0")}` : "";
  return `${l.hour % 12 || 12}${minute}${l.hour < 12 ? "am" : "pm"}`;
}

export function weekday(at: number, tz: string): string {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: format(tz).resolvedOptions().timeZone }).format(at);
}

/** "today", "yesterday", "on Monday", "on 4 March", "on 4 March 2025" */
export function sayDay(at: number, now: number, tz: string): string {
  const days = daysApart(at, now, tz);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `on ${weekday(at, tz)}`;
  const l = localTime(at, tz);
  const month = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(Date.UTC(l.year, l.month - 1, 1));
  return `on ${l.day} ${month}${l.year === localTime(now, tz).year ? "" : ` ${l.year}`}`;
}
