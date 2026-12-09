// Dates as the school sees them. Days start at midnight in the school's time zone
// (SCHOOL_TIME_ZONE, default Europe/Helsinki), not in UTC.

export const SCHOOL_TIME_ZONE = process.env.SCHOOL_TIME_ZONE?.trim() || "Europe/Helsinki";

/** The school-time calendar date of an instant, as YYYY-MM-DD. */
export function localDate(date: Date): string {
  // en-CA formats dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

/** How far school time is ahead of UTC at an instant, in milliseconds. */
function offsetMs(date: Date): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: SCHOOL_TIME_ZONE, hourCycle: "h23",
      year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
    }).formatToParts(date).map(part => [part.type, Number(part.value)]),
  ) as Record<string, number>;
  const asUtc = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!, parts.second!);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** The instant a school-time date (YYYY-MM-DD) starts. */
function midnight(day: string): Date {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  return new Date(utcMidnight.getTime() - offsetMs(utcMidnight));
}

/** A school-time date (YYYY-MM-DD) as instants: [start, end). */
export function schoolDate(day: string): { start: Date; end: Date } {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return { start: midnight(day), end: midnight(next.toISOString().slice(0, 10)) };
}

/** The school-time day an instant falls on: [start, end). */
export function schoolDay(date: Date): { start: Date; end: Date } {
  return schoolDate(localDate(date));
}

/** A YYYY-MM-DD date `days` later (or earlier, when negative). */
export function addDaysToDate(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * The instant `days` school days after another, at the same school time of day, so a
 * weekly 14:00 stays at 14:00 across a daylight saving change.
 */
export function addSchoolDays(date: Date, days: number): Date {
  const day = localDate(date);
  const sinceMidnight = date.getTime() - midnight(day).getTime();
  return new Date(midnight(addDaysToDate(day, days)).getTime() + sinceMidnight);
}

/** e.g. "12:45". */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: SCHOOL_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
}

/** e.g. "from 12:00 to 14:00 on Mon 7 Dec", or "from 12:00 on Mon 7 Dec to 09:00 on Tue 8 Dec". */
export function formatSpan(start: Date, end: Date): string {
  const startDay = formatDay(start);
  const endDay = formatDay(end);
  return startDay === endDay
    ? `from ${formatTime(start)} to ${formatTime(end)} on ${startDay}`
    : `from ${formatTime(start)} on ${startDay} to ${formatTime(end)} on ${endDay}`;
}

/** e.g. "Mon 7 Dec". */
export function formatDay(date: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: SCHOOL_TIME_ZONE, weekday: "short", day: "numeric", month: "short",
  }).format(date);
}
