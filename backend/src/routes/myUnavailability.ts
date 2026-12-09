import { Router } from "express";
import type { UnavailabilityRepeat } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { requireAuth, requireRole } from "../middleware/authMiddleware.js";
import { errorResponse } from "../lib/validation.js";
import { UNAVAILABILITY_ORDER } from "../lib/order.js";
import { addDaysToDate, localDate } from "../lib/schoolTime.js";
import {
  hasOccurrences,
  occurrencesOverlapping,
  REPEAT_DAYS,
  UNAVAILABILITY_SELECT,
  toUnavailability,
} from "../lib/unavailability.js";

// An instructor's own unavailability, at /users/me/unavailability. Admins decide it at
// /unavailability. Unblocking only frees time, so it needs no approval.
const router = Router();
router.use(requireAuth, requireRole("instructor"));

const DAY_MS = 24 * 60 * 60 * 1000;

// GET /users/me/unavailability
router.get("/", async (req, res) => {
  try {
    const rows = await prisma.unavailability.findMany({
      where: { instructorId: req.user!.id },
      orderBy: UNAVAILABILITY_ORDER,
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(200).json({ data: rows.map(toUnavailability) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to fetch unavailability", "FETCH_UNAVAILABILITY_ERROR");
  }
});

// POST /users/me/unavailability: pending until an admin decides.
router.post("/", async (req, res) => {
  try {
    const { reason } = req.body as { reason?: string | null };
    const repeat: UnavailabilityRepeat = req.body.repeat ?? "none";
    const repeatUntil: string | null = req.body.repeatUntil ?? null;
    const startsAt = new Date(req.body.startsAt);
    const endsAt = new Date(req.body.endsAt);

    if (endsAt <= startsAt) return errorResponse(res, 400, "endsAt must be after startsAt");
    if (startsAt < new Date()) {
      return errorResponse(res, 400, "Time in the past can't be blocked", "UNAVAILABILITY_IN_PAST");
    }
    if (repeat === "none" && repeatUntil !== null) {
      return errorResponse(res, 400, "repeatUntil is only for time that repeats");
    }
    if (repeat !== "none") {
      // Longer, and one occurrence would run into the next.
      if (endsAt.getTime() - startsAt.getTime() > REPEAT_DAYS[repeat] * DAY_MS) {
        return errorResponse(res, 400, `Time that repeats ${repeat} can't be longer than ${repeat === "daily" ? "a day" : "a week"}`);
      }
      if (repeatUntil !== null && repeatUntil < localDate(startsAt)) {
        return errorResponse(res, 400, "repeatUntil can't be before the first day");
      }
    }

    const row = await prisma.unavailability.create({
      data: {
        instructorId: req.user!.id,
        startsAt,
        endsAt,
        repeat,
        repeatUntil: repeatUntil === null ? null : new Date(repeatUntil),
        reason: reason?.trim() || null,
      },
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(201).json({ data: toUnavailability(row) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to save unavailability", "CREATE_UNAVAILABILITY_ERROR");
  }
});

/** The caller's block, or null. */
function findOwn(id: number, instructorId: number) {
  return prisma.unavailability.findFirst({ where: { id, instructorId }, select: UNAVAILABILITY_SELECT });
}

// POST /users/me/unavailability/:id/unblock: one occurrence, or it and those after it.
router.post("/:id/unblock", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const block = await findOwn(id, req.user!.id);
    if (!block) return errorResponse(res, 404, "Unavailability not found", "UNAVAILABILITY_NOT_FOUND");

    const from = new Date(req.body.occurrence);
    const scope: "occurrence" | "following" = req.body.scope;
    const occurrence = occurrencesOverlapping(block, from, new Date(from.getTime() + 1))
      .find(o => o.startsAt.getTime() === from.getTime());
    if (!occurrence) {
      return errorResponse(res, 400, "occurrence must be when one of the block's occurrences starts", "NOT_AN_OCCURRENCE");
    }

    const remaining = scope === "occurrence"
      ? { ...block, skippedStarts: [...block.skippedStarts, occurrence.startsAt] }
      // Up to the day before: a block occurs at most once a day.
      : { ...block, repeatUntil: new Date(addDaysToDate(localDate(occurrence.startsAt), -1)) };

    const unblocksAll = scope === "following" && occurrence.startsAt.getTime() === block.startsAt.getTime();
    if (block.repeat === "none" || unblocksAll || !hasOccurrences(remaining)) {
      await prisma.unavailability.delete({ where: { id } });
      return res.status(200).json({ data: null });
    }

    const updated = await prisma.unavailability.update({
      where: { id },
      data: scope === "occurrence" ? { skippedStarts: remaining.skippedStarts } : { repeatUntil: remaining.repeatUntil },
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(200).json({ data: toUnavailability(updated) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to unblock time", "UNBLOCK_UNAVAILABILITY_ERROR");
  }
});

// POST /users/me/unavailability/:id/acknowledge: the instructor has read why it was rejected.
router.post("/:id/acknowledge", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const block = await findOwn(id, req.user!.id);
    if (!block) return errorResponse(res, 404, "Unavailability not found", "UNAVAILABILITY_NOT_FOUND");

    const updated = await prisma.unavailability.update({
      where: { id },
      data: { rejectionAcknowledged: true },
      select: UNAVAILABILITY_SELECT,
    });
    return res.status(200).json({ data: toUnavailability(updated) });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to acknowledge", "ACKNOWLEDGE_UNAVAILABILITY_ERROR");
  }
});

// DELETE /users/me/unavailability/:id: the whole block, whatever its status.
router.delete("/:id", async (req, res) => {
  try {
    const { count } = await prisma.unavailability.deleteMany({
      where: { id: Number(req.params.id), instructorId: req.user!.id },
    });
    if (count === 0) return errorResponse(res, 404, "Unavailability not found", "UNAVAILABILITY_NOT_FOUND");
    return res.status(200).json({ data: { message: "Unavailability removed" } });
  } catch (err) {
    console.error(err);
    return errorResponse(res, 500, "Failed to remove unavailability", "DELETE_UNAVAILABILITY_ERROR");
  }
});

export default router;
