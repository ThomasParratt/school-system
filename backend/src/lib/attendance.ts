import type { AttendanceStatus } from "@prisma/client";
import { prisma } from "./prisma.js";
import { USER_ORDER } from "./order.js";

type RouteAnswer = { status: number; body: unknown };

function failure(status: number, message: string, code: string): RouteAnswer {
  return { status, body: { error: { message, code } } };
}

/** One student's mark in an attendance update. null removes the mark. */
export type AttendanceInput = { studentId: number; status: AttendanceStatus | null };

/** The session, if the caller may see it: any session for an admin (instructorId null), else only that instructor's. */
function findSession(sessionId: number, instructorId: number | null) {
  return prisma.classSession.findFirst({
    where: { id: sessionId, ...(instructorId !== null && { course: { instructorId } }) },
    select: { id: true, courseId: true },
  });
}

/**
 * The session's register: every student enrolled in its course, in USER_ORDER, with
 * their mark (null when not marked yet). Marks of students no longer enrolled are kept
 * but not listed.
 */
async function register(sessionId: number, courseId: number) {
  const students = await prisma.user.findMany({
    where: { enrollments: { some: { courseId } } },
    orderBy: USER_ORDER,
    select: {
      id: true,
      firstName: true,
      secondName: true,
      attendance: { where: { sessionId }, select: { status: true } },
    },
  });

  return students.map(({ attendance, ...student }) => ({
    student,
    status: attendance[0]?.status ?? null,
  }));
}

/** GET a session's attendance, shared by the admin route and the instructor's own one. */
export async function getAttendance(sessionId: number, instructorId: number | null): Promise<RouteAnswer> {
  const session = await findSession(sessionId, instructorId);
  if (!session) return failure(404, "Session not found", "SESSION_NOT_FOUND");

  return { status: 200, body: { data: await register(session.id, session.courseId) } };
}

/**
 * PATCH a session's attendance: marks (or unmarks) the students given and leaves the
 * others as they are. Every student must be enrolled in the session's course. Answers
 * the whole register.
 */
export async function updateAttendance(
  sessionId: number,
  instructorId: number | null,
  records: AttendanceInput[],
): Promise<RouteAnswer> {
  const session = await findSession(sessionId, instructorId);
  if (!session) return failure(404, "Session not found", "SESSION_NOT_FOUND");

  const studentIds = records.map(record => record.studentId);
  if (new Set(studentIds).size !== studentIds.length) {
    return failure(400, "Each student can be listed only once", "DUPLICATE_STUDENT");
  }

  const enrolled = await prisma.enrollment.findMany({
    where: { courseId: session.courseId, userId: { in: studentIds } },
    select: { userId: true },
  });
  const enrolledIds = new Set(enrolled.map(e => e.userId));
  const notEnrolled = studentIds.filter(id => !enrolledIds.has(id));
  if (notEnrolled.length > 0) {
    return failure(
      400,
      `Not enrolled in this session's course: student ${notEnrolled.join(", ")}`,
      "STUDENT_NOT_ENROLLED",
    );
  }

  await prisma.$transaction(
    records.map(({ studentId, status }) =>
      status === null
        ? prisma.attendance.deleteMany({ where: { sessionId, userId: studentId } })
        : prisma.attendance.upsert({
            where: { sessionId_userId: { sessionId, userId: studentId } },
            create: { sessionId, userId: studentId, status },
            update: { status },
          }),
    ),
  );

  return { status: 200, body: { data: await register(session.id, session.courseId) } };
}
