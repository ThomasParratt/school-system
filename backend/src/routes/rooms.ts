import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse, isPrismaError } from "../lib/validation.js";
import { ROOM_ORDER, SESSION_ORDER } from "../lib/order.js";
import { schoolDate } from "../lib/schoolTime.js";
import type { Prisma } from "@prisma/client";

const router = Router();

const ROOM_SELECT = { id: true, name: true, sortOrder: true } as const;

// GET /rooms
router.get("/", requireAuth, requireRole("admin", "instructor"), async (_req, res) => {
  try {
    const rooms = await prisma.room.findMany({ orderBy: ROOM_ORDER, select: ROOM_SELECT });
    return res.status(200).json({ data: rooms });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch rooms", "FETCH_ROOMS_ERROR");
  }
});

const SCHEDULE_SESSION_SELECT = {
  id: true,
  roomId: true,
  startsAt: true,
  endsAt: true,
  location: { select: { online: true } },
  course: {
    select: {
      title: true,
      language: true,
      instructor: { select: { firstName: true, secondName: true } },
      // Two at most: a course with exactly one student is one-to-one.
      enrollments: { take: 2, orderBy: { id: "asc" }, select: { user: { select: { firstName: true, secondName: true } } } },
    },
  },
} satisfies Prisma.ClassSessionSelect;

type ScheduleRow = Prisma.ClassSessionGetPayload<{ select: typeof SCHEDULE_SESSION_SELECT }>;

function toScheduleSession(row: ScheduleRow) {
  const { course } = row;
  const only = course.enrollments.length === 1 ? course.enrollments[0]!.user : null;
  return {
    id: row.id,
    roomId: row.roomId,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    course: course.title,
    language: course.language,
    instructor: `${course.instructor.firstName} ${course.instructor.secondName}`,
    student: only ? `${only.firstName} ${only.secondName}` : null,
    online: row.location.online,
  };
}

// Sessions that belong in a room: at the school, or online and taught from it.
const AT_SCHOOL: Prisma.ClassSessionWhereInput = {
  OR: [
    { location: { isSchool: true } },
    { location: { online: true, OR: [{ teachFromId: null }, { teachFrom: { isSchool: true } }] } },
  ],
};

// GET /rooms/schedule?date=YYYY-MM-DD
router.get("/schedule", requireAuth, requireRole("admin", "instructor"), async (req, res) => {
  try {
    const date = String(req.query.date);
    // The spec checks the shape; this catches a day that doesn't exist, e.g. 2026-02-30.
    const parsed = new Date(`${date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      return errorResponse(res, 400, "date must be a real day, e.g. 2026-12-07");
    }
    const day = schoolDate(date);
    const onDay = { startsAt: { gte: day.start, lt: day.end } };

    const [rooms, booked, unassigned] = await Promise.all([
      prisma.room.findMany({ orderBy: ROOM_ORDER, select: ROOM_SELECT }),
      prisma.classSession.findMany({
        where: { ...onDay, roomId: { not: null } },
        orderBy: SESSION_ORDER,
        select: SCHEDULE_SESSION_SELECT,
      }),
      prisma.classSession.findMany({
        where: { ...onDay, roomId: null, ...AT_SCHOOL },
        orderBy: SESSION_ORDER,
        select: SCHEDULE_SESSION_SELECT,
      }),
    ]);

    return res.status(200).json({
      data: {
        date,
        rooms,
        sessions: booked.map(toScheduleSession),
        unassigned: unassigned.map(toScheduleSession),
      },
    });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch the room schedule", "FETCH_ROOM_SCHEDULE_ERROR");
  }
});

// POST /rooms
router.post("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const { name, sortOrder } = req.body;
    const room = await prisma.room.create({
      data: { name: name.trim(), ...(sortOrder !== undefined && { sortOrder }) },
      select: ROOM_SELECT,
    });
    return res.status(201).json({ data: room });
  } catch (err) {
    console.error(err);
    if (isPrismaError(err, "P2002")) return errorResponse(res, 409, "A room with this name already exists", "ROOM_EXISTS");
    return errorResponse(res, 500, "Failed to create room", "CREATE_ROOM_ERROR");
  }
});

// PATCH /rooms/:id
router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name, sortOrder } = req.body;
    if (name === undefined && sortOrder === undefined) {
      return errorResponse(res, 400, "No valid fields provided", "EMPTY_UPDATE");
    }

    const room = await prisma.room.update({
      where: { id },
      data: { ...(name !== undefined && { name: name.trim() }), ...(sortOrder !== undefined && { sortOrder }) },
      select: ROOM_SELECT,
    });
    return res.status(200).json({ data: room });
  } catch (err) {
    console.error(err);
    if (isPrismaError(err, "P2025")) return errorResponse(res, 404, "Room not found", "ROOM_NOT_FOUND");
    if (isPrismaError(err, "P2002")) return errorResponse(res, 409, "A room with this name already exists", "ROOM_EXISTS");
    return errorResponse(res, 500, "Failed to update room", "UPDATE_ROOM_ERROR");
  }
});

// DELETE /rooms/:id
router.delete("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);

    const sessions = await prisma.classSession.count({ where: { roomId: id } });
    if (sessions > 0) {
      return errorResponse(res, 409,
        `${sessions} session${sessions === 1 ? " is" : "s are"} booked into this room. Move them to another room first.`,
        "ROOM_IN_USE");
    }

    await prisma.room.delete({ where: { id } });
    return res.status(200).json({ data: { message: "Room deleted successfully" } });
  } catch (err) {
    console.error(err);
    if (isPrismaError(err, "P2025")) return errorResponse(res, 404, "Room not found", "ROOM_NOT_FOUND");
    // A session booked between the count and the delete.
    if (isPrismaError(err, "P2003")) {
      return errorResponse(res, 409, "Sessions are booked into this room. Move them first.", "ROOM_IN_USE");
    }
    return errorResponse(res, 500, "Failed to delete room", "DELETE_ROOM_ERROR");
  }
});

export default router;
