import type { Location } from "../types";

/**
 * Whether sessions at a location are booked into a school room: those at the school,
 * and online ones taught from it (an online location without teachFrom is taught from
 * the school). Mirrors usesRooms in backend/src/lib/sessions.ts.
 */
export function usesRooms(locationId: number | undefined, locations: Location[]): boolean {
    const location = locations.find(l => l.id === locationId);
    if (!location) return false;
    if (location.isSchool) return true;
    if (!location.online) return false;
    const teachFrom = locations.find(l => l.id === location.teachFromId);
    return !teachFrom || teachFrom.isSchool;
}
