import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse, isPrismaError } from "../lib/validation.js";
import { SESSION_ORDER } from "../lib/order.js";
import { SESSION_SELECT, toSession, updateSession } from "../lib/sessions.js";
import { getAttendance, updateAttendance } from "../lib/attendance.js";
import { pageArgs, pageMeta, queryIntList, queryString } from "../lib/pagination.js";
import type { Prisma } from "@prisma/client";

const router = Router();

// GET /sessions?page&limit&q&courseId&from&to
router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const page = pageArgs(req);
    const q = queryString(req.query.q);
    const courseIds = queryIntList(req.query.courseId);
    const instructorIds = queryIntList(req.query.instructorId);
    const studentIds = queryIntList(req.query.studentId);
    const fromParam = queryString(req.query.from);
    const toParam = queryString(req.query.to);
    const from = fromParam ? new Date(fromParam) : undefined;
    const to = toParam ? new Date(toParam) : undefined;

    if (from && to && to <= from) {
      return errorResponse(res, 400, "to must be after from");
    }

    // Each filter narrows the list: a session must match every one given. Several IDs
    // in one filter widen it, so a session matching any of them passes that filter.
    const matches: Prisma.ClassSessionWhereInput[] = [
      ...(courseIds ? [{ courseId: { in: courseIds } }] : []),
      ...(instructorIds ? [{ course: { instructorId: { in: instructorIds } } }] : []),
      ...(studentIds ? [{ course: { enrollments: { some: { userId: { in: studentIds } } } } }] : []),
    ];

    const where: Prisma.ClassSessionWhereInput = {
      ...((from || to) && { startsAt: { ...(from && { gte: from }), ...(to && { lt: to }) } }),
      AND: [
        ...matches,
        ...(q
          ? [{
              OR: [
                { location: { name: { contains: q, mode: "insensitive" as const } } },
                { content: { contains: q, mode: "insensitive" as const } },
                { homework: { contains: q, mode: "insensitive" as const } },
              ],
            }]
          : []),
      ],
    };

    const findSessions = prisma.classSession.findMany({
      where,
      orderBy: SESSION_ORDER,
      skip: page.skip,
      take: page.take,
      select: SESSION_SELECT,
    });
    // One transaction, so the total counts the same rows the page was cut from.
    const [sessions, total] = await prisma.$transaction([findSessions, prisma.classSession.count({ where })]);

    return res.status(200).json({
      data: sessions.map(toSession),
      meta: pageMeta(page, total),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch sessions",
        code: "FETCH_SESSIONS_ERROR",
      },
    });
  }
});

// GET /sessions/:id
router.get("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const sessionId = Number(req.params.id);
    
    const session = await prisma.classSession.findUnique({
      where: { id: sessionId },
      select: SESSION_SELECT,
    });

    if (!session) return errorResponse(res, 404, "Session not found", "SESSION_NOT_FOUND");
    return res.status(200).json({
      data: toSession(session),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch session",
        code: "FETCH_SESSION_ERROR",
      },
    });
  }
});

// PATCH /sessions/:id
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const sessionId = Number(req.params.id);

      const { locationId, roomId, online, startsAt, endsAt, content, homework, ignoreConflicts } = req.body;
      const result = await updateSession(sessionId, null, { locationId, roomId, online, startsAt, endsAt, content, homework }, ignoreConflicts === true);
      return res.status(result.status).json(result.body);
    } catch (err: unknown) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "Session not found", "SESSION_NOT_FOUND");
      }
      return errorResponse(res, 500, "Failed to update session", "UPDATE_SESSION_ERROR");
    }
  }
);

// GET /sessions/:id/attendance
router.get("/:id/attendance", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const result = await getAttendance(Number(req.params.id), null);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch attendance", "FETCH_ATTENDANCE_ERROR");
  }
});

// PATCH /sessions/:id/attendance
router.patch("/:id/attendance", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const result = await updateAttendance(Number(req.params.id), null, req.body.records);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to update attendance", "UPDATE_ATTENDANCE_ERROR");
  }
});

// DELETE /sessions/:id
router.delete(
  "/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const sessionId = Number(req.params.id);

      await prisma.classSession.delete({
        where: { id: sessionId },
      });

      return res.status(200).json({
        data: {
          message: "Session deleted successfully",
        },
      });
    } catch (err) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "Session not found", "SESSION_NOT_FOUND");
      }
      return res.status(500).json({
        error: {
          message: "Failed to delete session",
          code: "DELETE_SESSION_ERROR",
        },
      });
    }
  }
);

export default router;