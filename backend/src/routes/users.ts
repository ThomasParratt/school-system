import { Router } from "express";
import bcrypt from "bcrypt";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse, isPrismaError } from "../lib/validation.js";
import { byName, byStart, COURSE_ORDER, UNAVAILABILITY_ORDER, USER_ORDER } from "../lib/order.js";
import { UNAVAILABILITY_SELECT } from "../lib/unavailability.js";
import { SESSION_SELECT, toSession, updateSession } from "../lib/sessions.js";
import { getAttendance, updateAttendance } from "../lib/attendance.js";
import { pageArgs, pageMeta, queryString } from "../lib/pagination.js";
import { authSession } from "../lib/auth.js";
import type { Prisma, Role } from "@prisma/client";

const router = Router();
const SALT_ROUNDS = 10;

// GET /users?page&limit&q&role
router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const page = pageArgs(req);
    const q = queryString(req.query.q);
    const role = queryString(req.query.role) as Role | undefined;

    const where: Prisma.UserWhereInput = {
      ...(role && { role }),
      ...(q && {
        OR: [
          { firstName: { contains: q, mode: "insensitive" } },
          { secondName: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
        ],
      }),
    };

    const findUsers = prisma.user.findMany({
      where,
      orderBy: USER_ORDER,
      skip: page.skip,
      take: page.take,
      select: {
        id: true,
        firstName: true,
        secondName: true,
        email: true,
        role: true,
        comments: true,
        createdAt: true,
        updatedAt: true,
        _count: { select: { enrollments: true } },
      },
    });
    // One transaction, so the total counts the same rows the page was cut from.
    const [users, total] = await prisma.$transaction([findUsers, prisma.user.count({ where })]);

    return res.status(200).json({
      data: users.map(({ _count, ...row }) => ({ ...row, enrollmentCount: _count.enrollments })),
      meta: pageMeta(page, total),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch users",
        code: "FETCH_USERS_ERROR",
      },
    });
  }
});

// POST /users (admin creates user)
router.post(
  "/",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      // Shape and field types are checked against openapi.yaml before this runs.
      const { firstName, secondName, email, password, role, comments } = req.body;
      const userRole = role === undefined ? "student" : role;

      const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);

      const user = await prisma.user.create({
        data: {
          firstName,
          secondName,
          email,
          password: hashedPassword,
          role: userRole,
          comments,
          // The admin chose this password, so the user replaces it on first login.
          mustChangePassword: true,
        },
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
      });

      return res.status(201).json({
        data: user,
      });
    } catch (err: unknown) {
      console.error(err);

      if (err && typeof err === "object" && "code" in err && err.code === "P2002") {
        return res.status(409).json({
          error: {
            message: "Email already exists",
            code: "EMAIL_ALREADY_EXISTS",
          },
        });
      }

      return res.status(500).json({
        error: {
          message: "Failed to create user",
          code: "CREATE_USER_ERROR",
        },
      });
    }
  }
);

// GET /users/me
router.get("/me", requireAuth, async (req, res) => {
  try {
    const userId = Number(req.user?.id ?? 0);

      if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
          error: {
            message: "Invalid user ID",
            code: "INVALID_ID",
          },
        });
      }

    const user = await prisma.user.findUnique({
      where: { id: userId },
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
    });

    if (!user) return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
    return res.status(200).json({ data: user });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch users",
        code: "FETCH_USERS_ERROR",
      },
    });
  }
});

// POST /users/me/password
router.post("/me/password", requireAuth, async (req, res) => {
  try {
    // Shape and field types are checked against openapi.yaml before this runs.
    const { currentPassword, newPassword } = req.body;

    const user = await prisma.user.findUnique({ where: { id: Number(req.user?.id) } });
    if (!user) return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");

    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return errorResponse(res, 400, "Current password is incorrect", "INVALID_CURRENT_PASSWORD");
    }
    if (newPassword === currentPassword) {
      return errorResponse(res, 400, "New password must differ from the current one", "PASSWORD_UNCHANGED");
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(newPassword, SALT_ROUNDS),
        mustChangePassword: false,
      },
    });

    // A new token, so the old one's mustChangePassword no longer blocks the user.
    return res.status(200).json({ data: authSession(updatedUser) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to change password", "CHANGE_PASSWORD_ERROR");
  }
});

// GET /users/me/courses
router.get("/me/courses", requireAuth, async (req, res) => {
  try {
    const userId = Number(req.user?.id ?? 0);

      if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
          error: {
            message: "Invalid user ID",
            code: "INVALID_ID",
          },
        });
      }
    // If the authenticated user is an instructor, return courses they teach
    if (req.user?.role === "instructor") {
      const taughtCourses = await prisma.course.findMany({
        where: { instructorId: userId },
        orderBy: COURSE_ORDER,
        select: {
          id: true,
          title: true,
          language: true,
          level: true,
          material: true,
          instructorId: true,
          createdAt: true,
          updatedAt: true,
          instructor: {
            select: {
              id: true,
              firstName: true,
              secondName: true,
            },
          },
        },
      });

      return res.status(200).json({
        data: taughtCourses,
      });
    }

    // Otherwise return courses the user is enrolled in
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        enrollments: {
          orderBy: { course: { title: "asc" } },
          select: {
            course: {
              select: {
                id: true,
                title: true,
                language: true,
                level: true,
                material: true,
                instructorId: true,
                createdAt: true,
                updatedAt: true,
                instructor: {
                  select: {
                    id: true,
                    firstName: true,
                    secondName: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    const courses = user?.enrollments.map(e => e.course) ?? [];

    return res.status(200).json({
      data: courses,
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

// GET /users/me/sessions
router.get("/me/sessions", requireAuth, async (req, res) => {
  try {
    const userId = Number(req.user?.id ?? 0);

      if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
          error: {
            message: "Invalid user ID",
            code: "INVALID_ID",
          },
        });
      }


    // If instructor, return sessions for courses they teach
    if (req.user?.role === "instructor") {
      const taughtCoursesWithSessions = await prisma.course.findMany({
        where: { instructorId: userId },
        select: {
          sessions: {
            select: SESSION_SELECT,
          },
        },
      });

      const sessions = taughtCoursesWithSessions.flatMap(c => c.sessions).sort(byStart).map(toSession);

      return res.status(200).json({
        data: sessions,
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        enrollments: {
          select: {
            course: {
              select: {
                sessions: {
                  select: SESSION_SELECT,
                },
              },
            },
          },
        },
      },
    });

    const sessions = (user?.enrollments.flatMap(e => e.course.sessions) ?? []).sort(byStart).map(toSession);

    return res.status(200).json({
      data: sessions,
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

// GET /users/me/unavailability (instructors only)
router.get("/me/unavailability", requireAuth, requireRole("instructor"), async (req, res) => {
  try {
    const rows = await prisma.unavailability.findMany({
      where: { instructorId: req.user!.id },
      orderBy: UNAVAILABILITY_ORDER,
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(200).json({ data: rows });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch unavailability", "FETCH_UNAVAILABILITY_ERROR");
  }
});

// POST /users/me/unavailability (instructors only): pending until an admin decides.
router.post("/me/unavailability", requireAuth, requireRole("instructor"), async (req, res) => {
  try {
    const { reason } = req.body as { reason?: string | null };
    const startsAt = new Date(req.body.startsAt);
    const endsAt = new Date(req.body.endsAt);
    if (endsAt <= startsAt) return errorResponse(res, 400, "endsAt must be after startsAt");

    const row = await prisma.unavailability.create({
      data: { instructorId: req.user!.id, startsAt, endsAt, reason: reason?.trim() || null },
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(201).json({ data: row });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to save unavailability", "CREATE_UNAVAILABILITY_ERROR");
  }
});

// DELETE /users/me/unavailability/:id (instructors only), whatever its status.
router.delete("/me/unavailability/:id", requireAuth, requireRole("instructor"), async (req, res) => {
  try {
    const { count } = await prisma.unavailability.deleteMany({
      where: { id: Number(req.params.id), instructorId: req.user!.id },
    });
    if (count === 0) return errorResponse(res, 404, "Unavailability not found", "UNAVAILABILITY_NOT_FOUND");
    return res.status(200).json({ data: { message: "Unavailability withdrawn" } });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to withdraw unavailability", "DELETE_UNAVAILABILITY_ERROR");
  }
});

// GET /users/me/students (instructors only)
router.get("/me/students", requireAuth, requireRole("instructor"), async (req, res) => {
  try {
    const userId = Number(req.user?.id ?? 0);

    if (!Number.isInteger(userId) || userId <= 0) {
      return res.status(400).json({
        error: {
          message: "Invalid user ID",
          code: "INVALID_ID",
        },
      });
    }

    // Find enrollments for courses taught by this instructor
    const enrollments = await prisma.enrollment.findMany({
      where: {
        course: {
          instructorId: userId,
        },
      },
      select: {
        courseId: true,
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
      orderBy: { courseId: "asc" },
    });

    // One entry per student, with the instructor's courses they're enrolled in.
    type Student = (typeof enrollments)[number]["user"] & { courseIds: number[] };
    const studentsById = new Map<number, Student>();
    for (const e of enrollments) {
      const student = studentsById.get(e.user.id) ?? { ...e.user, courseIds: [] };
      student.courseIds.push(e.courseId);
      studentsById.set(e.user.id, student);
    }

    const students = [...studentsById.values()].sort(byName);

    return res.status(200).json({ data: students });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch students",
        code: "FETCH_STUDENTS_ERROR",
      },
    });
  }
});

// GET /users/:id
router.get("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const userId = Number(req.params.id);
    
    const user = await prisma.user.findUnique({
      where: { id: userId },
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
    });

    if (!user) return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
    return res.status(200).json({
      data: user,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: "Failed to fetch user",
        code: "FETCH_USER_ERROR",
      },
    });
  }
});

// PATCH /users/:id
router.patch(
  "/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const userId = Number(req.params.id);
      
      const { firstName, secondName, email, comments } = req.body ?? {};

      const updateData: {
        firstName?: string;
        secondName?: string;
        email?: string;
        comments?: string | null;
      } = {};

      if (firstName !== undefined) updateData.firstName = firstName;
      if (secondName !== undefined) updateData.secondName = secondName;
      if (email !== undefined) updateData.email = email;
      if (comments !== undefined) updateData.comments = comments;
    
      if (Object.keys(updateData).length === 0) {
        return res.status(400).json({
          error: {
            message: "No valid fields provided",
            code: "EMPTY_UPDATE",
          },
        });
      }

      const updatedUser = await prisma.user.update({
        where: { id: userId },
        data: updateData,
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
      });

      return res.status(200).json({
        data: updatedUser,
      });
  } catch (err: unknown) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
      }
      if (isPrismaError(err, "P2002")) {
        return errorResponse(res, 409, "Email already exists", "EMAIL_ALREADY_EXISTS");
      }
      return errorResponse(res, 500, "Failed to update user", "UPDATE_USER_ERROR");
    }
  }
)


// DELETE /users/:id
router.delete(
  "/:id",
  requireAuth,
  requireRole("admin"),
  async (req, res) => {
    try {
      const userId = Number(req.params.id);

      await prisma.user.delete({
        where: { id: userId },
      });

      return res.status(200).json({
        data: {
          message: "User deleted successfully",
        },
      });
    } catch (err) {
      console.error(err);

      if (isPrismaError(err, "P2025")) {
        return errorResponse(res, 404, "User not found", "USER_NOT_FOUND");
      }
      return res.status(500).json({
        error: {
          message: "Failed to delete user",
          code: "DELETE_USER_ERROR",
        },
      });
    }
  }
);

// GET /users/:id/enrollments
router.get("/:id/enrollments", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const userId = Number(req.params.id);
    
    const enrollments = await prisma.enrollment.findMany({
      where: { userId: userId },
      orderBy: [{ course: { title: "asc" } }, { id: "asc" }],
      include: {
        course: true,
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

// PATCH /users/me/sessions/:id
router.patch(
  "/me/sessions/:id",
  requireAuth,
  requireRole("instructor"),
  async (req, res) => {
    try {
      const userId = Number(req.user?.id ?? 0);

      if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
          error: {
            message: "Invalid user ID",
            code: "INVALID_ID",
          },
        });
      }
      
      const sessionId = Number(req.params.id);

      // No ignoreConflicts here: only admins can override a schedule conflict.
      const { locationId, roomId, online, startsAt, endsAt, content, homework } = req.body;
      const result = await updateSession(sessionId, userId, { locationId, roomId, online, startsAt, endsAt, content, homework }, false);
      return res.status(result.status).json(result.body);
    } catch (err: unknown) {
      console.error(err);

      return errorResponse(res, 500, "Failed to update session", "UPDATE_SESSION_ERROR");
    }
  }
);

// GET /users/me/sessions/:id
router.get(
  "/me/sessions/:id",
  requireAuth,
  requireRole("instructor", "student"),
  async (req, res) => {
    try {
      const userId = Number(req.user?.id ?? 0);

      if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(400).json({
          error: {
            message: "Invalid user ID",
            code: "INVALID_ID",
          },
        });
      }
      
      const sessionId = Number(req.params.id);

      const session = await prisma.classSession.findFirst({
        where: {
          id: sessionId,
          course: req.user?.role === "instructor"
            ? { instructorId: userId }
            : { enrollments: { some: { userId } } },
        },
        select: SESSION_SELECT,
      });

      if (!session) {
        return res.status(404).json({
          error: {
            message: "Session not found",
            code: "SESSION_NOT_FOUND",
          },
        });
      }

      return res.status(200).json({
        data: toSession(session),
      });
    } catch (err: unknown) {
      console.error(err);

      return errorResponse(res, 500, "Failed to fetch session", "FETCH_SESSION_ERROR");
    }
  }
);

// GET /users/me/sessions/:id/attendance (a session the instructor teaches)
router.get("/me/sessions/:id/attendance", requireAuth, requireRole("instructor"), async (req, res) => {
  try {
    const result = await getAttendance(Number(req.params.id), Number(req.user?.id));
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch attendance", "FETCH_ATTENDANCE_ERROR");
  }
});

// PATCH /users/me/sessions/:id/attendance (a session the instructor teaches)
router.patch("/me/sessions/:id/attendance", requireAuth, requireRole("instructor"), async (req, res) => {
  try {
    const result = await updateAttendance(Number(req.params.id), Number(req.user?.id), req.body.records);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to update attendance", "UPDATE_ATTENDANCE_ERROR");
  }
});

export default router;
