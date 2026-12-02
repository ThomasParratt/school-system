import type { Location } from "../types";

/**
 * Whether sessions at a location are booked into a school room: those at the school,
 * online or not. Mirrors usesRooms in backend/src/lib/sessions.ts.
 */
export function usesRooms(locationId: number | undefined, locations: Location[]): boolean {
    return locations.find(l => l.id === locationId)?.isSchool ?? false;
}
