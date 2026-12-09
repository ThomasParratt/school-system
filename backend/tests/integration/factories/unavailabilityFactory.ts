import type { UnavailabilityRepeat, UnavailabilityStatus } from "@prisma/client";
import { prisma } from "../../../src/lib/prisma.js";

export async function createUnavailability(overrides: {
	instructorId: number;
	startsAt: Date;
	endsAt: Date;
	status?: UnavailabilityStatus;
	reason?: string | null;
	repeat?: UnavailabilityRepeat;
	/** YYYY-MM-DD. */
	repeatUntil?: string | null;
	skippedStarts?: Date[];
}) {
	return prisma.unavailability.create({
		data: {
			instructorId: overrides.instructorId,
			startsAt: overrides.startsAt,
			endsAt: overrides.endsAt,
			status: overrides.status ?? "pending",
			reason: overrides.reason ?? null,
			repeat: overrides.repeat ?? "none",
			repeatUntil: overrides.repeatUntil ? new Date(overrides.repeatUntil) : null,
			skippedStarts: overrides.skippedStarts ?? [],
		},
	});
}
