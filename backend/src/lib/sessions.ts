import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { checkSchedule, type Placement } from "./schedule.js";

/** One lesson. A session without a stated end is one lesson long. */
export const DEFAULT_SESSION_MINUTES = 45;

export function defaultEndsAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() + DEFAULT_SESSION_MINUTES * 60 * 1000);
}

/** The columns a session is answered with. toSession() turns the location into its name. */
export const SESSION_SELECT = {
  id: true,
  courseId: true,
  locationId: true,
  location: { select: { name: true } },
  startsAt: true,
  endsAt: true,
  content: true,
  homework: true,
  createdAt: true,
} satisfies Prisma.ClassSessionSelect;

type SessionRow = Prisma.ClassSessionGetPayload<{ select: typeof SESSION_SELECT }>;

/** A session as the API answers it (the spec's ClassSession). */
export function toSession(row: SessionRow) {
  return { ...row, location: row.location.name };
}

/** The fields of a create or update body that decide where and when a session is. */
export type SessionPlacementInput = {
  locationId?: number | undefined;
  startsAt?: string | undefined;
  /** null: one lesson after the start. */
  endsAt?: string | null | undefined;
};

type ExistingSession = { id: number; courseId: number; locationId: number; startsAt: Date; endsAt: Date };

export type PlannedSession =
  | { error: { status: number; message: string; code: string } }
  | {
      placement: Placement;
      /** Whether the place or time changes, so the instructor's schedule needs checking. */
      moved: boolean;
    };

/**
 * Where and when a new or changed session would be, from the request body and the
 * session as it is now (none when creating). Checks the rules the spec can't: the
 * end is after the start, and the location exists.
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
  if (input.locationId !== undefined) {
    const location = await prisma.location.findUnique({ where: { id: locationId }, select: { id: true } });
    if (!location) return { error: { status: 400, message: "Location not found", code: "LOCATION_NOT_FOUND" } };
  }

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
    existing.startsAt.getTime() !== startsAt.getTime() ||
    existing.endsAt.getTime() !== endsAt.getTime();

  return {
    placement: { ...(existing && { sessionId: existing.id }), courseId, locationId, startsAt, endsAt },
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
  const { locationId, startsAt, endsAt, content, homework } = input;
  if ([locationId, startsAt, endsAt, content, homework].every(value => value === undefined)) {
    return failure(400, "No valid fields provided", "EMPTY_UPDATE");
  }

  const existing = await prisma.classSession.findFirst({
    where: { id: sessionId, ...(instructorId !== null && { course: { instructorId } }) },
    select: { id: true, courseId: true, locationId: true, startsAt: true, endsAt: true },
  });
  if (!existing) return failure(404, "Session not found", "SESSION_NOT_FOUND");

  const planned = await planSession(existing.courseId, { locationId, startsAt, endsAt }, existing);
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
      startsAt: placement.startsAt,
      endsAt: placement.endsAt,
      ...(content !== undefined && { content }),
      ...(homework !== undefined && { homework }),
    },
    select: SESSION_SELECT,
  });

  return { status: 200, body: { data: toSession(updated), ...(warnings.length > 0 && { warnings }) } };
}
