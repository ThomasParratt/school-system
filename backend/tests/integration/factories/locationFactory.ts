import { randomUUID } from "node:crypto";
import { prisma } from "../../../src/lib/prisma.js";

type LocationOverrides = {
	name?: string;
	address?: string | null;
	latitude?: number | null;
	longitude?: number | null;
	online?: boolean;
	isSchool?: boolean;
	teachFromId?: number | null;
};

export async function createLocation(overrides: LocationOverrides = {}) {
	return prisma.location.create({
		data: {
			name: overrides.name ?? `Test Location ${randomUUID()}`,
			address: overrides.address ?? null,
			latitude: overrides.latitude ?? null,
			longitude: overrides.longitude ?? null,
			online: overrides.online ?? false,
			isSchool: overrides.isSchool ?? false,
			teachFromId: overrides.teachFromId ?? null,
		},
	});
}

/** The location with this name, created (without an address) if there is none yet. */
export async function locationNamed(name: string) {
	return (await prisma.location.findUnique({ where: { name } })) ?? createLocation({ name });
}
