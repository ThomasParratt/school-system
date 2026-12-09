import { prisma } from "./prisma.js";
import { SESSION_ORDER, UNAVAILABILITY_ORDER } from "./order.js";
import { mayOverlap, occurrencesOverlapping } from "./unavailability.js";
import { formatDay, formatSpan, formatTime, schoolDay } from "./schoolTime.js";
import { getTravelService, TravelServiceUnavailable, type Coordinates, type GeocodeResult } from "./travel.js";

// Checks that an instructor can teach a session where and when it is planned: none of
// their other sessions overlaps it, it isn't in time off of theirs that an admin
// approved, and on the same day there's time to travel from the
// session before it and on to the session after it, with TRAVEL_BUFFER_MINUTES to spare.

export type ScheduleConflict = {
  code: "INSTRUCTOR_DOUBLE_BOOKED" | "INSTRUCTOR_UNAVAILABLE" | "INSUFFICIENT_TRAVEL_TIME";
  message: string;
};

/**
 * A conflict blocks the change unless an admin overrides it. Warnings say what
 * couldn't be checked (Digitransit unreachable, a location without an address); the
 * change goes ahead with them.
 */
export type ScheduleCheck = { conflict: ScheduleConflict | null; warnings: string[] };

/** A session as it would be after the change. sessionId is left out for a new one. */
export type Placement = {
  sessionId?: number;
  courseId: number;
  locationId: number;
  startsAt: Date;
  endsAt: Date;
};

// A session's location is where the instructor is, also for an online session.
const LOCATION_SELECT = {
  id: true,
  name: true,
  address: true,
  latitude: true,
  longitude: true,
} as const;

const NEIGHBOUR_SELECT = {
  startsAt: true,
  endsAt: true,
  course: { select: { title: true } },
  location: { select: LOCATION_SELECT },
} as const;

type Place = { id: number; name: string; address: string | null; latitude: number | null; longitude: number | null };
type ScheduledSession = { title: string; startsAt: Date; endsAt: Date; location: Place };

const MINUTE_MS = 60 * 1000;

/** Time on top of the journey between sessions at different places, e.g. to find the room. */
export const TRAVEL_BUFFER_MINUTES = 10;

/**
 * Checks a session against its instructor's other sessions. `instructorId` checks it
 * for another instructor instead, as when its course is being reassigned.
 */
export async function checkSchedule(placement: Placement, instructorId?: number): Promise<ScheduleCheck> {
  const [course, location] = await Promise.all([
    prisma.course.findUniqueOrThrow({
      where: { id: placement.courseId },
      select: { title: true, instructorId: true },
    }),
    prisma.location.findUniqueOrThrow({ where: { id: placement.locationId }, select: LOCATION_SELECT }),
  ]);
  const teacherId = instructorId ?? course.instructorId;
  const session: ScheduledSession = { title: course.title, startsAt: placement.startsAt, endsAt: placement.endsAt, location };

  // The instructor's other sessions across all of their courses, and the course's own
  // other sessions (which are the old instructor's while a reassignment is checked).
  const others = {
    OR: [{ course: { instructorId: teacherId } }, { courseId: placement.courseId }],
    ...(placement.sessionId !== undefined && { id: { not: placement.sessionId } }),
  };

  const during = { startsAt: { lt: placement.endsAt }, endsAt: { gt: placement.startsAt } };
  const [overlapping, blocks] = await Promise.all([
    prisma.classSession.findFirst({
      where: { ...others, ...during },
      orderBy: SESSION_ORDER,
      select: NEIGHBOUR_SELECT,
    }),
    prisma.unavailability.findMany({
      where: { instructorId: teacherId, status: "approved", ...mayOverlap(placement.startsAt, placement.endsAt) },
      orderBy: UNAVAILABILITY_ORDER,
      select: { startsAt: true, endsAt: true, repeat: true, repeatUntil: true, skippedStarts: true },
    }),
  ]);
  const unavailable = blocks.flatMap(block => occurrencesOverlapping(block, placement.startsAt, placement.endsAt))[0];
  if (overlapping || unavailable) {
    const teacher = await prisma.user.findUniqueOrThrow({
      where: { id: teacherId },
      select: { firstName: true, secondName: true },
    });
    const instructor = `${teacher.firstName} ${teacher.secondName}`;
    if (!overlapping) {
      return {
        conflict: {
          code: "INSTRUCTOR_UNAVAILABLE",
          message: `${instructor} is unavailable ${formatSpan(unavailable!.startsAt, unavailable!.endsAt)}.`,
        },
        warnings: [],
      };
    }
    return {
      conflict: {
        code: "INSTRUCTOR_DOUBLE_BOOKED",
        message: `${instructor} already teaches ${overlapping.course.title} from ` +
          `${formatTime(overlapping.startsAt)} to ${formatTime(overlapping.endsAt)} on ${formatDay(overlapping.startsAt)}.`,
      },
      warnings: [],
    };
  }

  const day = schoolDay(placement.startsAt);
  const [before, after] = await Promise.all([
    prisma.classSession.findFirst({
      where: { ...others, startsAt: { gte: day.start }, endsAt: { lte: placement.startsAt } },
      orderBy: [{ endsAt: "desc" }, { id: "desc" }],
      select: NEIGHBOUR_SELECT,
    }),
    prisma.classSession.findFirst({
      where: { ...others, startsAt: { gte: placement.endsAt, lt: day.end } },
      orderBy: SESSION_ORDER,
      select: NEIGHBOUR_SELECT,
    }),
  ]);

  const warnings: string[] = [];
  const legs: [ScheduledSession, ScheduledSession][] = [];
  if (before) legs.push([{ ...before, title: before.course.title }, session]);
  if (after) legs.push([session, { ...after, title: after.course.title }]);

  for (const [from, to] of legs) {
    const conflict = await checkTravel(from, to, warnings);
    if (conflict) return { conflict, warnings: [] };
  }
  return { conflict: null, warnings };
}

/**
 * Looks an address up, preferring matches near the school, so an address typed without
 * a city finds the one in the school's town. Null when it isn't a real street address.
 * Throws TravelServiceUnavailable when Digitransit can't be asked.
 */
export async function lookUpAddress(address: string): Promise<GeocodeResult | null> {
  const school = await prisma.location.findFirst({
    where: { isSchool: true, latitude: { not: null }, longitude: { not: null } },
    select: { latitude: true, longitude: true },
  });
  const near = school?.latitude != null && school.longitude != null
    ? { latitude: school.latitude, longitude: school.longitude }
    : undefined;
  return getTravelService().geocode(address, near);
}

/**
 * The place's coordinates, looking its address up (and saving the result) if that
 * hasn't been done yet. Null when it has no address or Digitransit can't find it.
 * Throws TravelServiceUnavailable when Digitransit can't be asked.
 */
async function coordinatesOf(place: Place): Promise<Coordinates | null> {
  if (place.latitude !== null && place.longitude !== null) {
    return { latitude: place.latitude, longitude: place.longitude };
  }
  if (!place.address) return null;

  const found = await lookUpAddress(place.address);
  if (!found) return null;
  await prisma.location.update({
    where: { id: place.id },
    data: { latitude: found.latitude, longitude: found.longitude },
  });
  return { latitude: found.latitude, longitude: found.longitude };
}

async function checkTravel(from: ScheduledSession, to: ScheduledSession, warnings: string[]): Promise<ScheduleConflict | null> {
  const origin = from.location;
  const destination = to.location;
  if (origin.id === destination.id) return null;

  const route = `from ${origin.name} to ${destination.name}`;
  try {
    const originCoordinates = await coordinatesOf(origin);
    const destinationCoordinates = await coordinatesOf(destination);
    const missing = !originCoordinates ? origin : !destinationCoordinates ? destination : null;
    if (missing || !originCoordinates || !destinationCoordinates) {
      warnings.push(`Travel time ${route} wasn't checked: ${missing?.name} has no address that Digitransit can find.`);
      return null;
    }

    const { arrival, complete } = await getTravelService()
      .earliestArrival(originCoordinates, destinationCoordinates, from.endsAt);
    const latestArrival = new Date(to.startsAt.getTime() - TRAVEL_BUFFER_MINUTES * MINUTE_MS);
    if (arrival && arrival <= latestArrival) return null;

    if (!complete) {
      warnings.push(`Travel time ${route} on ${formatDay(from.endsAt)} was only checked for walking, which doesn't leave enough time: ` +
        "public transport timetables for that date aren't available yet.");
      return null;
    }
    if (!arrival) {
      warnings.push(`Travel time ${route} wasn't checked: Digitransit found no route.`);
      return null;
    }

    const travel = Math.ceil((arrival.getTime() - from.endsAt.getTime()) / MINUTE_MS);
    const gap = Math.round((to.startsAt.getTime() - from.endsAt.getTime()) / MINUTE_MS);
    return {
      code: "INSUFFICIENT_TRAVEL_TIME",
      message: `Not enough time to travel ${route}: needs ${travel + TRAVEL_BUFFER_MINUTES} min ` +
        `(${travel} min travel + ${TRAVEL_BUFFER_MINUTES} min buffer), gap is ${gap} min. ` +
        `${from.title} ends at ${formatTime(from.endsAt)} and ${to.title} starts at ${formatTime(to.startsAt)} ` +
        `on ${formatDay(to.startsAt)}.`,
    };
  } catch (err) {
    if (err instanceof TravelServiceUnavailable) {
      warnings.push(`Travel time ${route} wasn't checked: ${err.message}.`);
      return null;
    }
    throw err;
  }
}

/**
 * Checks a course's sessions that haven't ended yet against another instructor's
 * schedule, before the course is given to them. Stops at the first conflict.
 */
export async function checkReassignment(courseId: number, instructorId: number, now = new Date()): Promise<ScheduleCheck> {
  const sessions = await prisma.classSession.findMany({
    where: { courseId, endsAt: { gt: now } },
    orderBy: SESSION_ORDER,
    select: { id: true, locationId: true, startsAt: true, endsAt: true },
  });

  const warnings = new Set<string>();
  for (const session of sessions) {
    const check = await checkSchedule(
      { sessionId: session.id, courseId, locationId: session.locationId, startsAt: session.startsAt, endsAt: session.endsAt },
      instructorId,
    );
    if (check.conflict) return { conflict: check.conflict, warnings: [] };
    check.warnings.forEach(warning => warnings.add(warning));
  }
  return { conflict: null, warnings: [...warnings] };
}
