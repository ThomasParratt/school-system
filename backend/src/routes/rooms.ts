import { Router } from "express";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse, isPrismaError } from "../lib/validation.js";
import { ROOM_ORDER } from "../lib/order.js";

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
