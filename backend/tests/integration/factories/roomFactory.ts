import { randomUUID } from "node:crypto";
import { prisma } from "../../../src/lib/prisma.js";

export async function createRoom(overrides: { name?: string; sortOrder?: number } = {}) {
	return prisma.room.create({
		data: {
			name: overrides.name ?? `Room ${randomUUID()}`,
			sortOrder: overrides.sortOrder ?? 0,
		},
	});
}
