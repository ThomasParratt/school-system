import type { UnavailabilityStatus } from "@prisma/client";
import { prisma } from "../../../src/lib/prisma.js";

export async function createUnavailability(overrides: {
	instructorId: number;
	startsAt: Date;
	endsAt: Date;
	status?: UnavailabilityStatus;
	reason?: string | null;
}) {
	return prisma.unavailability.create({
		data: {
			instructorId: overrides.instructorId,
			startsAt: overrides.startsAt,
			endsAt: overrides.endsAt,
			status: overrides.status ?? "pending",
			reason: overrides.reason ?? null,
		},
	});
}
