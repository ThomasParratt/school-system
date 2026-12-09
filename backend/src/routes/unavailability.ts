import { Router } from "express";
import type { Prisma, UnavailabilityStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse } from "../lib/validation.js";
import { UNAVAILABILITY_ORDER } from "../lib/order.js";
import { queryIntList, queryString } from "../lib/pagination.js";
import { sessionsDuring, UNAVAILABILITY_SELECT } from "../lib/unavailability.js";

// Admins deciding instructors' requests to be unavailable. Instructors make and
// withdraw their own at /users/me/unavailability.
const router = Router();

// GET /unavailability?status&instructorId&endsAfter&startsBefore
router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const status = queryString(req.query.status) as UnavailabilityStatus | undefined;
    const instructorIds = queryIntList(req.query.instructorId);
    const endsAfter = queryString(req.query.endsAfter);
    const startsBefore = queryString(req.query.startsBefore);

    const where: Prisma.UnavailabilityWhereInput = {
      ...(status && { status }),
      ...(instructorIds && { instructorId: { in: instructorIds } }),
      ...(endsAfter && { endsAt: { gt: new Date(endsAfter) } }),
      ...(startsBefore && { startsAt: { lt: new Date(startsBefore) } }),
    };
    const rows = await prisma.unavailability.findMany({ where, orderBy: UNAVAILABILITY_ORDER, select: UNAVAILABILITY_SELECT });
    return res.status(200).json({ data: rows });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch unavailability", "FETCH_UNAVAILABILITY_ERROR");
  }
});

// PATCH /unavailability/:id
router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status, ignoreConflicts } = req.body as { status: "approved" | "rejected"; ignoreConflicts?: boolean };

    const existing = await prisma.unavailability.findUnique({
      where: { id },
      select: { instructorId: true, startsAt: true, endsAt: true },
    });
    if (!existing) return errorResponse(res, 404, "Unavailability not found", "UNAVAILABILITY_NOT_FOUND");

    if (status === "approved" && ignoreConflicts !== true) {
      const clash = await sessionsDuring(existing.instructorId, existing.startsAt, existing.endsAt);
      if (clash) return errorResponse(res, 409, clash, "SESSIONS_DURING_UNAVAILABILITY");
    }

    const updated = await prisma.unavailability.update({ where: { id }, data: { status }, select: UNAVAILABILITY_SELECT });
    return res.status(200).json({ data: updated });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to update unavailability", "UPDATE_UNAVAILABILITY_ERROR");
  }
});

export default router;
