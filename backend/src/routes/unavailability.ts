import { Router } from "express";
import type { Prisma, UnavailabilityStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse } from "../lib/validation.js";
import { UNAVAILABILITY_ORDER } from "../lib/order.js";
import { queryIntList, queryString } from "../lib/pagination.js";
import { hasOccurrenceIn, mayOverlap, sessionsDuring, toUnavailability, UNAVAILABILITY_SELECT } from "../lib/unavailability.js";

// Admins deciding instructors' requests to be unavailable. Instructors make, unblock
// and remove their own at /users/me/unavailability.
const router = Router();
router.use(requireAuth, requireRole("admin"));

// GET /unavailability?status&instructorId&endsAfter&startsBefore
router.get("/", async (req, res) => {
  try {
    const status = queryString(req.query.status) as UnavailabilityStatus | undefined;
    const instructorIds = queryIntList(req.query.instructorId);
    const endsAfterParam = queryString(req.query.endsAfter);
    const startsBeforeParam = queryString(req.query.startsBefore);
    const endsAfter = endsAfterParam ? new Date(endsAfterParam) : undefined;
    const startsBefore = startsBeforeParam ? new Date(startsBeforeParam) : undefined;

    const where: Prisma.UnavailabilityWhereInput = {
      ...(status && { status }),
      ...(instructorIds && { instructorId: { in: instructorIds } }),
      ...mayOverlap(endsAfter, startsBefore),
    };
    const rows = await prisma.unavailability.findMany({ where, orderBy: UNAVAILABILITY_ORDER, select: UNAVAILABILITY_SELECT });
    // mayOverlap is a first cut; drop blocks whose occurrences all miss the range.
    const matching = endsAfter || startsBefore
      ? rows.filter(row => hasOccurrenceIn(row, endsAfter ?? row.startsAt, startsBefore))
      : rows;
    return res.status(200).json({ data: matching.map(toUnavailability) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch unavailability", "FETCH_UNAVAILABILITY_ERROR");
  }
});

// GET /unavailability/pending-count: for the badge on the admin's Unavailability tab.
router.get("/pending-count", async (_req, res) => {
  try {
    const rows = await prisma.unavailability.findMany({
      where: { status: "pending", ...mayOverlap(new Date()) },
      select: { startsAt: true, endsAt: true, repeat: true, repeatUntil: true, skippedStarts: true },
    });
    const now = new Date();
    const count = rows.filter(row => hasOccurrenceIn(row, now)).length;
    return res.status(200).json({ data: { count } });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to count pending unavailability", "FETCH_UNAVAILABILITY_ERROR");
  }
});

// PATCH /unavailability/:id
router.patch("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status, reason, ignoreConflicts } = req.body as {
      status: "approved" | "rejected";
      reason?: string;
      ignoreConflicts?: boolean;
    };

    const existing = await prisma.unavailability.findUnique({
      where: { id },
      select: { instructorId: true, startsAt: true, endsAt: true, repeat: true, repeatUntil: true, skippedStarts: true },
    });
    if (!existing) return errorResponse(res, 404, "Unavailability not found", "UNAVAILABILITY_NOT_FOUND");

    const rejectionReason = reason?.trim() ?? "";
    if (status === "rejected" && !rejectionReason) {
      return errorResponse(res, 400, "Give the instructor a reason for rejecting it", "REASON_REQUIRED");
    }
    if (status === "approved" && ignoreConflicts !== true) {
      const clash = await sessionsDuring(existing.instructorId, existing);
      if (clash) return errorResponse(res, 409, clash, "SESSIONS_DURING_UNAVAILABILITY");
    }

    const updated = await prisma.unavailability.update({
      where: { id },
      data: status === "rejected"
        // A new rejection is news to the instructor, also after an earlier one.
        ? { status, rejectionReason, rejectionAcknowledged: false }
        : { status, rejectionReason: null, rejectionAcknowledged: false },
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(200).json({ data: toUnavailability(updated) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to update unavailability", "UPDATE_UNAVAILABILITY_ERROR");
  }
});

export default router;
