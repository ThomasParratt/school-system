import type { Prisma, UnavailabilityRepeat } from "@prisma/client";
import { prisma } from "./prisma.js";
import { SESSION_ORDER } from "./order.js";
import { addDaysToDate, addSchoolDays, formatSpan, localDate, schoolDate } from "./schoolTime.js";

/** The columns unavailability is read with. toUnavailability() makes it the spec's Unavailability. */
export const UNAVAILABILITY_SELECT = {
  id: true,
  instructorId: true,
  instructor: { select: { id: true, firstName: true, secondName: true } },
  startsAt: true,
  endsAt: true,
  repeat: true,
  repeatUntil: true,
  skippedStarts: true,
  reason: true,
  status: true,
  rejectionReason: true,
  rejectionAcknowledged: true,
  createdAt: true,
} satisfies Prisma.UnavailabilitySelect;

type UnavailabilityRow = Prisma.UnavailabilityGetPayload<{ select: typeof UNAVAILABILITY_SELECT }>;

/** A row as the API answers it: repeatUntil as a date (YYYY-MM-DD). */
export function toUnavailability(row: UnavailabilityRow) {
  return { ...row, repeatUntil: row.repeatUntil ? dateOnly(row.repeatUntil) : null };
}

/** A @db.Date value, which Prisma reads as midnight UTC, as YYYY-MM-DD. */
export function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Days between occurrences. */
export const REPEAT_DAYS: Record<Exclude<UnavailabilityRepeat, "none">, number> = { daily: 1, weekly: 7 };

const DAY_MS = 24 * 60 * 60 * 1000;

/** What decides when a block's occurrences are. */
export type Series = {
  startsAt: Date;
  endsAt: Date;
  repeat: UnavailabilityRepeat;
  repeatUntil: Date | null;
  skippedStarts: Date[];
};

export type Occurrence = { startsAt: Date; endsAt: Date };

/** When the last occurrence must start before: the end of repeatUntil's school day. Null for ever. */
function seriesLimit(series: Series): Date | null {
  if (series.repeat === "none") return new Date(series.startsAt.getTime() + 1);
  return series.repeatUntil ? schoolDate(dateOnly(series.repeatUntil)).end : null;
}

/** More occurrences than any real range holds: a caller asked about one without an end. */
const MAX_OCCURRENCES = 10_000;

/**
 * The block's occurrences, skipped ones left out, that overlap [from, to). The range
 * must be bounded: a block that repeats for ever has occurrences without end. Use
 * hasOccurrenceIn() to ask about an open-ended range.
 */
export function occurrencesOverlapping(series: Series, from: Date, to: Date): Occurrence[] {
  const duration = series.endsAt.getTime() - series.startsAt.getTime();
  const limit = seriesLimit(series);
  const skipped = new Set(series.skippedStarts.map(date => date.getTime()));
  const step = series.repeat === "none" ? 0 : REPEAT_DAYS[series.repeat];

  // A day's slack either side of the estimate covers daylight saving shifts.
  let k = step === 0 ? 0 : Math.max(0, Math.floor((from.getTime() - duration - series.startsAt.getTime()) / (step * DAY_MS)) - 1);
  const found: Occurrence[] = [];
  for (let steps = 0; ; k++, steps++) {
    // A throw answers 500, where an endless loop would hang the whole server.
    if (steps > MAX_OCCURRENCES) throw new Error("Unavailability occurrences asked for over an unbounded range");
    const startsAt = step === 0 ? series.startsAt : addSchoolDays(series.startsAt, k * step);
    if (startsAt >= to || (limit && startsAt >= limit)) break;
    const endsAt = new Date(startsAt.getTime() + duration);
    if (endsAt > from && !skipped.has(startsAt.getTime())) found.push({ startsAt, endsAt });
    if (step === 0) break;
  }
  return found;
}

/**
 * Whether a block has an occurrence overlapping [from, to). Without `to`, any from
 * `from` on, so a block that repeats for ever always has one.
 */
export function hasOccurrenceIn(series: Series, from: Date, to?: Date): boolean {
  const end = to ?? seriesLimit(series);
  if (!end) return true;
  return occurrencesOverlapping(series, from, end).length > 0;
}

/** Whether a block has any occurrence left, e.g. after the instructor unblocks some. */
export function hasOccurrences(series: Series): boolean {
  return hasOccurrenceIn(series, series.startsAt);
}

/**
 * Blocks that may have an occurrence overlapping [from, to); occurrencesOverlapping()
 * says which do. Either bound can be left out.
 */
export function mayOverlap(from?: Date, to?: Date): Prisma.UnavailabilityWhereInput {
  return {
    ...(to && { startsAt: { lt: to } }),
    ...(from && {
      OR: [
        { repeat: "none", endsAt: { gt: from } },
        {
          repeat: { not: "none" },
          // A day early, for an occurrence on repeatUntil that runs past midnight.
          OR: [{ repeatUntil: null }, { repeatUntil: { gte: new Date(addDaysToDate(localDate(from), -1)) } }],
        },
      ],
    }),
  };
}

/**
 * What stops an admin approving the time: the instructor's sessions in it, which an
 * approval would leave in time they can't teach. Null when there are none.
 */
export async function sessionsDuring(instructorId: number, series: Series): Promise<string | null> {
  const limit = seriesLimit(series);
  const [candidates, instructor] = await Promise.all([
    prisma.classSession.findMany({
      where: {
        course: { instructorId },
        endsAt: { gt: series.startsAt },
        ...(limit && { startsAt: { lt: new Date(limit.getTime() + DAY_MS) } }),
      },
      orderBy: SESSION_ORDER,
      select: { startsAt: true, endsAt: true, course: { select: { title: true } } },
    }),
    prisma.user.findUniqueOrThrow({ where: { id: instructorId }, select: { firstName: true, secondName: true } }),
  ]);
  const clashing = candidates.filter(session => occurrencesOverlapping(series, session.startsAt, session.endsAt).length > 0);
  const first = clashing[0];
  if (!first) return null;

  const others = clashing.length - 1;
  return `${instructor.firstName} ${instructor.secondName} teaches ${first.course.title} ${formatSpan(first.startsAt, first.endsAt)}` +
    (others > 0 ? ` and ${others} more session${others === 1 ? "" : "s"} in this time` : "") +
    ". Move them first, or approve anyway.";
}
