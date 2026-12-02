import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { checkSchedule, type Placement } from "./schedule.js";
import { formatDay, formatTime } from "./schoolTime.js";

/** One lesson. A session without a stated end is one lesson long. */
export const DEFAULT_SESSION_MINUTES = 45;

export function defaultEndsAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() + DEFAULT_SESSION_MINUTES * 60 * 1000);
}

/** The columns a session is answered with. toSession() turns the location and room into names. */
export const SESSION_SELECT = {
  id: true,
  courseId: true,
  locationId: true,
  location: { select: { name: true } },
  roomId: true,
  room: { select: { name: true } },
  startsAt: true,
  endsAt: true,
  content: true,
  homework: true,
  createdAt: true,
} satisfies Prisma.ClassSessionSelect;

type SessionRow = Prisma.ClassSessionGetPayload<{ select: typeof SESSION_SELECT }>;

/** A session as the API answers it (the spec's ClassSession). */
export function toSession(row: SessionRow) {
  return { ...row, location: row.location.name, room: row.room?.name ?? null };
}

/** The fields of a create or update body that decide where and when a session is. */
export type SessionPlacementInput = {
  locationId?: number | undefined;
  startsAt?: string | undefined;
  /** null: one lesson after the start. */
  endsAt?: string | null | undefined;
  roomId?: number | null | undefined;
};

type ExistingSession = {
  id: number;
  courseId: number;
  locationId: number;
  roomId: number | null;
  startsAt: Date;
  endsAt: Date;
};

type PlanError = { error: { status: number; message: string; code: string } };

const planError = (status: number, message: string, code: string): PlanError => ({ error: { status, message, code } });

export type PlannedSession =
  | PlanError
  | {
      placement: Placement;
      roomId: number | null;
      /** Whether the place, room or time changes, so the schedules need checking. */
      moved: boolean;
    };

/**
 * Whether sessions at a location are booked into one of the school's rooms: those at
 * the school, and online ones taught from it (an online location without teachFrom is
 * taught from the school).
 */
async function usesRooms(locationId: number): Promise<boolean | null> {
  const location = await prisma.location.findUnique({
    where: { id: locationId },
    select: { isSchool: true, online: true, teachFrom: { select: { isSchool: true } } },
  });
  if (!location) return null;
  return location.isSchool || (location.online && (location.teachFrom === null || location.teachFrom.isSchool));
}

/**
 * Where and when a new or changed session would be, from the request body and the
 * session as it is now (none when creating). Checks the rules the spec can't: the end
 * is after the start, the location and room exist, a session at the school has a room
 * (and no other has one), and the room is free.
 */
export async function planSession(
  courseId: number,
  input: SessionPlacementInput,
  existing: ExistingSession | null,
): Promise<PlannedSession> {
  const startsAt = input.startsAt !== undefined ? new Date(input.startsAt) : existing?.startsAt;
  if (!startsAt) return { error: { status: 400, message: "startsAt is required", code: "VALIDATION_ERROR" } };

  const endsAt =
    input.endsAt === null ? defaultEndsAt(startsAt)
    : input.endsAt !== undefined ? new Date(input.endsAt)
    : existing ? existing.endsAt
    : defaultEndsAt(startsAt);
  if (endsAt <= startsAt) {
    return { error: { status: 400, message: "endsAt must be after startsAt", code: "VALIDATION_ERROR" } };
  }

  const locationId = input.locationId ?? existing?.locationId;
  if (locationId === undefined) {
    return { error: { status: 400, message: "locationId is required", code: "VALIDATION_ERROR" } };
  }
  const atSchool = await usesRooms(locationId);
  if (atSchool === null) return planError(400, "Location not found", "LOCATION_NOT_FOUND");

  // A room given for a place without rooms is a mistake; one kept from before the
  // session moved away from the school is dropped.
  if (!atSchool && input.roomId !== undefined && input.roomId !== null) {
    return planError(400, "Only sessions at the school, and online sessions taught from it, have a room", "ROOM_NOT_ALLOWED");
  }
  const roomId = atSchool ? (input.roomId !== undefined ? input.roomId : existing?.roomId ?? null) : null;

  // The unique (courseId, startsAt) constraint, checked first so it isn't reported as
  // the instructor being double-booked.
  if (!existing || existing.startsAt.getTime() !== startsAt.getTime()) {
    const clash = await prisma.classSession.findFirst({
      where: { courseId, startsAt, ...(existing && { id: { not: existing.id } }) },
      select: { id: true },
    });
    if (clash) {
      return { error: { status: 409, message: "A session already exists at this start time", code: "SESSION_EXISTS" } };
    }
  }

  const moved = !existing ||
    existing.locationId !== locationId ||
    existing.roomId !== roomId ||
    existing.startsAt.getTime() !== startsAt.getTime() ||
    existing.endsAt.getTime() !== endsAt.getTime();

  // Sessions saved before rooms existed keep working for edits that don't move them.
  if (atSchool && roomId === null && moved) {
    return planError(400, "Choose a room: sessions at the school, and online sessions taught from it, need one", "ROOM_REQUIRED");
  }

  if (roomId !== null && moved) {
    const room = await prisma.room.findUnique({ where: { id: roomId }, select: { name: true } });
    if (!room) return planError(400, "Room not found", "ROOM_NOT_FOUND");

    // A room holds one class at a time, so this can't be overridden.
    const booked = await prisma.classSession.findFirst({
      where: {
        roomId,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(existing && { id: { not: existing.id } }),
      },
      orderBy: { startsAt: "asc" },
      select: { startsAt: true, endsAt: true, course: { select: { title: true } } },
    });
    if (booked) {
      return planError(409,
        `${room.name} is booked for ${booked.course.title} from ${formatTime(booked.startsAt)} to ` +
        `${formatTime(booked.endsAt)} on ${formatDay(booked.startsAt)}.`,
        "ROOM_BOOKED");
    }
  }

  return {
    placement: { ...(existing && { sessionId: existing.id }), courseId, locationId, startsAt, endsAt },
    roomId,
    moved,
  };
}

export type SessionUpdateInput = SessionPlacementInput & {
  content?: string | null | undefined;
  homework?: string | null | undefined;
};

type RouteAnswer = { status: number; body: unknown };

function failure(status: number, message: string, code: string): RouteAnswer {
  return { status, body: { error: { message, code } } };
}

/**
 * PATCH for a session, shared by the admin route and the instructor's own one. With
 * an instructorId, only that instructor's sessions can be found. A change of place or
 * time is checked against the instructor's other sessions; ignoreConflicts (admins
 * only) saves despite a conflict.
 */
export async function updateSession(
  sessionId: number,
  instructorId: number | null,
  input: SessionUpdateInput,
  ignoreConflicts: boolean,
): Promise<RouteAnswer> {
  const { locationId, roomId, startsAt, endsAt, content, homework } = input;
  if ([locationId, roomId, startsAt, endsAt, content, homework].every(value => value === undefined)) {
    return failure(400, "No valid fields provided", "EMPTY_UPDATE");
  }

  const existing = await prisma.classSession.findFirst({
    where: { id: sessionId, ...(instructorId !== null && { course: { instructorId } }) },
    select: { id: true, courseId: true, locationId: true, roomId: true, startsAt: true, endsAt: true },
  });
  if (!existing) return failure(404, "Session not found", "SESSION_NOT_FOUND");

  const planned = await planSession(existing.courseId, { locationId, roomId, startsAt, endsAt }, existing);
  if ("error" in planned) return failure(planned.error.status, planned.error.message, planned.error.code);

  let warnings: string[] = [];
  if (planned.moved && !ignoreConflicts) {
    const check = await checkSchedule(planned.placement);
    if (check.conflict) return failure(409, check.conflict.message, check.conflict.code);
    warnings = check.warnings;
  }

  const { placement } = planned;
  const updated = await prisma.classSession.update({
    where: { id: sessionId },
    data: {
      locationId: placement.locationId,
      roomId: planned.roomId,
      startsAt: placement.startsAt,
      endsAt: placement.endsAt,
      ...(content !== undefined && { content }),
      ...(homework !== undefined && { homework }),
    },
    select: SESSION_SELECT,
  });

  return { status: 200, body: { data: toSession(updated), ...(warnings.length > 0 && { warnings }) } };
}
