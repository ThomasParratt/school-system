import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { Prisma, type Language, type Level } from "@prisma/client";
import { errorResponse, isPrismaError } from "../lib/validation.js";
import { COURSE_ORDER, SESSION_ORDER } from "../lib/order.js";
import { planSession, SESSION_SELECT, toSession } from "../lib/sessions.js";
import { checkReassignment, checkSchedule } from "../lib/schedule.js";
import { pageArgs, pageMeta, queryInt, queryString } from "../lib/pagination.js";

const router = Router();

// GET /courses?page&limit&q&language&level&instructorId
router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const page = pageArgs(req);
    const q = queryString(req.query.q);
    const language = queryString(req.query.language) as Language | undefined;
    const level = queryString(req.query.level) as Level | undefined;
    const instructorId = queryInt(req.query.instructorId);

    const where: Prisma.CourseWhereInput = {
      ...(language && { language }),
      ...(level && { level }),
      ...(instructorId && { instructorId }),
      ...(q && {
        OR: [
          { title: { contains: q, mode: "insensitive" } },
          { instructor: { firstName: { contains: q, mode: "insensitive" } } },
          { instructor: { secondName: { contains: q, mode: "insensitive" } } },
        ],
      }),
    };

    const findCourses = prisma.course.findMany({
      where,
      orderBy: COURSE_ORDER,
      skip: page.skip,
      take: page.take,
      select: {
        id: true,
        title: true,
        language: true,
        level: true,
        material: true,
        instructorId: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { enrollments: true } },
      },
    });
    // One transaction, so the total counts the same rows the page was cut from.
    const [courses, total] = await prisma.$transaction([findCourses, prisma.course.count({ where })]);

    return res.status(200).json({
      data: courses.map(({ _count, ...row }) => ({ ...row, enrollmentCount: _count.enrollments })),
      meta: pageMeta(page, total),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch courses",
        code: "FETCH_COURSES_ERROR",
      },
    });
  }
});

// POST /courses
router.post(
  "/",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      // Shape and field types are checked against openapi.yaml before this runs.
      const { title, language, level, instructorId, material } = req.body;

      const instructor = await prisma.user.findUnique({
        where: { id: instructorId },
        select: { id: true, role: true },
      });
      if (!instructor || instructor.role !== "instructor") {
        return errorResponse(res, 404, "Instructor not found", "INSTRUCTOR_NOT_FOUND");
      }

      const course = await prisma.course.create({
        data: {
          title,
          language: language as Language,
          level: level as Level,
          material,
          instructor: {
            connect: {
              id: instructorId,
            },
          },
        },
        select: {
          id: true,
          title: true,
          language: true,
          level: true,
          material: true,
          instructorId: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      return res.status(201).json({
        data: course,
      });
    } catch (err: unknown) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "Instructor not found", "INSTRUCTOR_NOT_FOUND");
      }
      return res.status(500).json({
        error: {
          message: "Failed to create course",
          code: "CREATE_COURSE_ERROR",
        },
      });
    }
  }
);

// GET /courses/:id
router.get("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const courseId = Number(req.params.id);
    
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: {
        id: true,
        title: true,
        language: true,
        level: true,
        material: true,
        instructorId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!course) return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
    return res.status(200).json({ data: course });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch course", "FETCH_COURSE_ERROR");
  }
});

// PATCH /courses/:id
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const courseId = Number(req.params.id);
      
      const { title, language, level, material, instructorId, ignoreConflicts } = req.body;

      const updateData: Prisma.CourseUpdateInput = {};

      if (title !== undefined) updateData.title = title;
      if (language !== undefined) updateData.language = language;
      if (level !== undefined) updateData.level = level;
      if (material !== undefined) updateData.material = material;

      if (instructorId !== undefined) {
        updateData.instructor = {
          connect: {
            id: instructorId,
          },
        };
      }
    
      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({
          error: {
            message: "No valid fields provided",
            code: "EMPTY_UPDATE",
          },
        });
      }
      if (instructorId !== undefined) {
        const instructor = await prisma.user.findUnique({
          where: { id: instructorId },
          select: { role: true },
        });
        if (!instructor || instructor.role !== "instructor") {
          return errorResponse(res, 404, "Instructor not found", "INSTRUCTOR_NOT_FOUND");
        }
      }

      // A new instructor must be able to teach the course's coming sessions, unless an
      // admin who has seen the conflict saves anyway.
      let warnings: string[] = [];
      if (instructorId !== undefined && ignoreConflicts !== true) {
        const current = await prisma.course.findUnique({ where: { id: courseId }, select: { instructorId: true } });
        if (!current) return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
        if (current.instructorId !== instructorId) {
          const check = await checkReassignment(courseId, instructorId);
          if (check.conflict) return errorResponse(res, 409, check.conflict.message, check.conflict.code);
          warnings = check.warnings;
        }
      }

      const updatedCourse = await prisma.course.update({
        where: { id: courseId },
        data: updateData,
        select: {
          id: true,
          title: true,
          language: true,
          level: true,
          material: true,
          instructorId: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      return res.status(200).json({
        data: updatedCourse,
        ...(warnings.length > 0 && { warnings }),
      });
  } catch (err: unknown) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "Course or instructor not found", "NOT_FOUND");
      }
      return errorResponse(res, 500, "Failed to update course", "UPDATE_COURSE_ERROR");
    }
  }
)


// DELETE /courses/:id
router.delete(
  "/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const courseId = Number(req.params.id);

      await prisma.course.delete({
        where: { id: courseId },
      });

      return res.status(200).json({
        data: {
          message: "Course deleted successfully",
        },
      });
    } catch (err) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
      }
      return res.status(500).json({
        error: {
          message: "Failed to delete course",
          code: "DELETE_COURSE_ERROR",
        },
      });
    }
  }
);

// GET /courses/:id/sessions
router.get("/:id/sessions", requireAuth, async (req, res) => {
  try {
    const courseId = Number(req.params.id);
      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { id: true },
      });
      if (!course) return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
      
      const sessions = await prisma.classSession.findMany({
      where: { courseId: courseId },
      orderBy: SESSION_ORDER,
      select: SESSION_SELECT,
    });

    return res.status(200).json({
      data: sessions.map(toSession),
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

// POST /courses/:id/sessions
router.post(
  "/:id/sessions",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const courseId = Number(req.params.id);

      // Shape and field types are checked against openapi.yaml before this runs.
      const { locationId, roomId, online, startsAt, endsAt, content, homework, ignoreConflicts } = req.body;

      const course = await prisma.course.findUnique({
        where: { id: courseId },
        select: { id: true },
      });
      if (!course) return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");

      const planned = await planSession(courseId, { locationId, roomId, startsAt, endsAt }, null);
      if ("error" in planned) {
        return errorResponse(res, planned.error.status, planned.error.message, planned.error.code);
      }

      // An admin who has seen the conflict can save anyway.
      let warnings: string[] = [];
      if (ignoreConflicts !== true) {
        const check = await checkSchedule(planned.placement);
        if (check.conflict) return errorResponse(res, 409, check.conflict.message, check.conflict.code);
        warnings = check.warnings;
      }

      const session = await prisma.classSession.create({
        data: {
          courseId,
          locationId: planned.placement.locationId,
          roomId: planned.roomId,
          online: online ?? false,
          startsAt: planned.placement.startsAt,
          endsAt: planned.placement.endsAt,
          content: content ?? null,
          homework: homework ?? null,
        },
        select: SESSION_SELECT,
      });

      return res.status(201).json({
        data: toSession(session),
        ...(warnings.length > 0 && { warnings }),
      });
    } catch (err: unknown) {
      console.error(err);

      if (isPrismaError(err, "P2002")) {
        return errorResponse(res, 409, "A session already exists at this start time", "SESSION_EXISTS");
      }
      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
      }
      return res.status(500).json({
        error: {
          message: "Failed to create session",
          code: "CREATE_SESSION_ERROR",
        },
      });
    }
  }
);

// POST /courses/:id/enroll
router.post(
  "/:id/enroll",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const courseId = Number(req.params.id);

      const { userId } = req.body;

      const [course, user] = await Promise.all([
        prisma.course.findUnique({ where: { id: courseId }, select: { id: true } }),
        prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } }),
      ]);
      if (!course) return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
      if (!user) return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
      if (user.role !== "student") return errorResponse(res, 400, "Only students can enroll", "INVALID_ENROLLMENT_USER");

      const enrollment = await prisma.enrollment.create({
        data: {
          userId,
          courseId,
        },
        select: {
          id: true,
          userId: true,
          courseId: true,
          createdAt: true,
        },
      });

      return res.status(201).json({
        data: enrollment,
      });
    } catch (err: unknown) {
      console.error(err);

      // Handle unique constraint violation (duplicate enrollment)
      if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
        return res.status(409).json({
          error: {
            message: "Student is already enrolled in this course",
            code: "ENROLLMENT_EXISTS",
          },
        });
      }

      return res.status(500).json({
        error: {
          message: "Failed to create enrollment",
          code: "CREATE_ENROLLMENT_ERROR",
        },
      });
    }
  }
);

// DELETE /courses/:courseId/enrollments/:studentId
router.delete(
  "/:courseId/enrollments/:studentId",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const courseId = Number(req.params.courseId);
      const studentId = Number(req.params.studentId);

      await prisma.enrollment.delete({
        where: {
          userId_courseId: {
            userId: studentId,
            courseId,
          },
        },
      });

      return res.status(200).json({
        data: {
          message: "Enrollment deleted successfully",
        },
      });
    } catch (err: unknown) {
      if (err && typeof err === "object" && "code" in err && err.code === "P2025") {
        return res.status(404).json({
          error: {
            message: "Enrollment not found",
            code: "ENROLLMENT_NOT_FOUND",
          },
        });
      }

      console.error(err);

      return res.status(500).json({
        error: {
          message: "Failed to delete enrollment",
          code: "DELETE_ENROLLMENT_ERROR",
        },
      });
    }
  }
);

// GET /courses/:id/enrollments
router.get("/:id/enrollments", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const courseId = Number(req.params.id);
    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true },
    });
    if (!course) return errorResponse(res, 404, "Course not found", "COURSE_NOT_FOUND");
    
    const enrollments = await prisma.enrollment.findMany({
      where: { courseId: courseId },
      orderBy: [{ user: { secondName: "asc" } }, { user: { firstName: "asc" } }, { id: "asc" }],
      include: {
        // Never select the password hash.
        user: {
          select: {
            id: true,
            firstName: true,
            secondName: true,
            email: true,
            role: true,
            comments: true,
            createdAt: true,
            updatedAt: true,
          },
        },
      },
    });
    return res.status(200).json({
      data: enrollments,
    });
    } catch (err) {
      console.error(err);
      return res.status(500).json({
        error: {
          message: "Failed to fetch enrollments",
          code: "FETCH_ENROLLMENTS_ERROR",
        },
      });
    }
  });

export default router;