import { prisma } from "../../../src/lib/prisma.js";
import { defaultEndsAt } from "../../../src/lib/sessions.js";
import { createCourse } from "./courseFactory.js";
import { locationNamed } from "./locationFactory.js";

type SessionOverrides = {
	courseId?: number;
	locationId?: number;
	/** A location by name, created if needed. Ignored when locationId is given. */
	location?: string;
	roomId?: number | null;
	online?: boolean;
	startsAt?: Date;
	/** Leave out or pass null for one lesson (45 minutes) after startsAt. */
	endsAt?: Date | null;
	content?: string | null;
	homework?: string | null;
};

export async function createSession(overrides: SessionOverrides = {}) {
	const courseId = overrides.courseId ?? (await createCourse()).id;
	const locationId = overrides.locationId ?? (await locationNamed(overrides.location ?? "Room 101")).id;
	const startsAt = overrides.startsAt ?? new Date("2026-01-01T09:00:00.000Z");

	return prisma.classSession.create({
		data: {
			courseId,
			locationId,
			roomId: overrides.roomId ?? null,
			online: overrides.online ?? false,
			startsAt,
			endsAt: overrides.endsAt ?? defaultEndsAt(startsAt),
			content: overrides.content ?? "Lesson content",
			homework: overrides.homework ?? "Homework",
		},
	});
}
