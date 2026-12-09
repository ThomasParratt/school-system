import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { SESSION_ORDER } from "./order.js";
import { formatSpan } from "./schoolTime.js";

/** The columns unavailability is answered with (the spec's Unavailability). */
export const UNAVAILABILITY_SELECT = {
  id: true,
  instructorId: true,
  instructor: { select: { id: true, firstName: true, secondName: true } },
  startsAt: true,
  endsAt: true,
  reason: true,
  status: true,
  createdAt: true,
} satisfies Prisma.UnavailabilitySelect;

/**
 * What stops an admin approving the time: the instructor's sessions in it, which an
 * approval would leave in time they can't teach. Null when there are none.
 */
export async function sessionsDuring(instructorId: number, startsAt: Date, endsAt: Date): Promise<string | null> {
  const where: Prisma.ClassSessionWhereInput = {
    course: { instructorId },
    startsAt: { lt: endsAt },
    endsAt: { gt: startsAt },
  };
  const [first, count, instructor] = await Promise.all([
    prisma.classSession.findFirst({
      where,
      orderBy: SESSION_ORDER,
      select: { startsAt: true, endsAt: true, course: { select: { title: true } } },
    }),
    prisma.classSession.count({ where }),
    prisma.user.findUniqueOrThrow({ where: { id: instructorId }, select: { firstName: true, secondName: true } }),
  ]);
  if (!first) return null;

  const others = count - 1;
  return `${instructor.firstName} ${instructor.secondName} teaches ${first.course.title} ${formatSpan(first.startsAt, first.endsAt)}` +
    (others > 0 ? ` and ${others} more session${others === 1 ? "" : "s"} in this time` : "") +
    ". Move them first, or approve anyway.";
}
