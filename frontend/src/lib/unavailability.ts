import type { Unavailability } from "../types";

// Repeating time off as the calendar shows it. Occurrences step by local days, so a
// weekly 14:00 stays at 14:00 across a daylight saving change, as the API counts them
// in the school's time zone (the same as the browser's at the school).

export type Occurrence = { start: Date; end: Date };

const REPEAT_DAYS = { daily: 1, weekly: 7 } as const;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight at the end of a YYYY-MM-DD date, local time: the last occurrence starts before it. */
function endOfDay(day: string): Date {
    const [year, month, date] = day.split("-").map(Number);
    return new Date(year!, month! - 1, date! + 1);
}

/** The block's occurrences, unblocked ones left out, that overlap [from, to). */
export function occurrences(block: Unavailability, from: Date, to: Date): Occurrence[] {
    const first = new Date(block.startsAt);
    const duration = new Date(block.endsAt).getTime() - first.getTime();
    if (block.repeat === "none") {
        const end = new Date(first.getTime() + duration);
        return first < to && end > from ? [{ start: first, end }] : [];
    }

    const step = REPEAT_DAYS[block.repeat];
    const limit = block.repeatUntil ? endOfDay(block.repeatUntil) : null;
    const skipped = new Set(block.skippedStarts.map(start => new Date(start).getTime()));
    const found: Occurrence[] = [];
    // A step's slack covers a daylight saving shift.
    for (let k = Math.max(0, Math.floor((from.getTime() - duration - first.getTime()) / (step * DAY_MS)) - 1); ; k++) {
        const start = new Date(first);
        start.setDate(first.getDate() + k * step);
        if (start >= to || (limit && start >= limit)) return found;
        const end = new Date(start.getTime() + duration);
        if (end > from && !skipped.has(start.getTime())) found.push({ start, end });
    }
}

const DAY: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

/** e.g. "Mon 7 Dec 2026, 12:00–15:00", or "Mon 7 Dec 2026, 12:00 – Wed 9 Dec 2026, 09:00". */
export function formatSpan(start: Date, end: Date): string {
    const startDay = start.toLocaleDateString([], DAY);
    const endDay = end.toLocaleDateString([], DAY);
    const startTime = start.toLocaleTimeString([], TIME);
    const endTime = end.toLocaleTimeString([], TIME);
    return startDay === endDay
        ? `${startDay}, ${startTime}–${endTime}`
        : `${startDay}, ${startTime} – ${endDay}, ${endTime}`;
}

/** A YYYY-MM-DD date as e.g. "Mon 1 Mar 2027". */
export function formatDate(day: string): string {
    const [year, month, date] = day.split("-").map(Number);
    return new Date(year!, month! - 1, date!).toLocaleDateString([], DAY);
}

/** How often it repeats, e.g. "Every week until Mon 1 Mar 2027", or null when it doesn't. */
export function describeRepeat(block: Unavailability): string | null {
    if (block.repeat === "none") return null;
    const every = block.repeat === "daily" ? "Every day" : "Every week";
    return block.repeatUntil ? `${every} until ${formatDate(block.repeatUntil)}` : `${every}, with no end date`;
}

/** When and how often, e.g. "Mon 7 Dec 2026, 12:00–15:00 · Every week, with no end date". */
export function describeBlock(block: Unavailability): string {
    return [formatSpan(new Date(block.startsAt), new Date(block.endsAt)), describeRepeat(block)].filter(Boolean).join(" · ");
}
