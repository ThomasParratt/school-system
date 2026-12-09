import { ApiError } from "../services/http";
import { showError } from "./errors";

/** The API's 409 codes for a session that doesn't fit its instructor's day. */
const SCHEDULE_CONFLICTS = new Set(["INSTRUCTOR_DOUBLE_BOOKED", "INSTRUCTOR_UNAVAILABLE", "INSUFFICIENT_TRAVEL_TIME"]);

export function isScheduleConflict(err: unknown): err is ApiError {
    return err instanceof ApiError && err.status === 409 && err.code !== undefined && SCHEDULE_CONFLICTS.has(err.code);
}

/** Tells the user what the API couldn't check, e.g. travel time when Digitransit was down. */
export function showWarnings(warnings: string[] | undefined): void {
    if (warnings?.length) alert(`Saved, but:\n\n${warnings.join("\n\n")}`);
}

/**
 * Saves a change the API checks against an instructor's schedule (a session, or a
 * course's instructor) and reports the outcome. On a schedule conflict an admin
 * (`canOverride`) is shown the API's message and asked whether to save anyway, which
 * saves again with ignoreConflicts. Answers whether it was saved, so a calendar can
 * undo a drag that wasn't.
 */
export async function saveWithScheduleCheck(
    save: (ignoreConflicts: boolean) => Promise<{ warnings?: string[] }>,
    { canOverride }: { canOverride: boolean }
): Promise<boolean> {
    try {
        showWarnings((await save(false)).warnings);
        return true;
    } catch (err) {
        if (!(canOverride && isScheduleConflict(err))) {
            showError(err);
            return false;
        }
        if (!confirm(`${err.message}\n\nSave anyway?`)) return false;
    }

    try {
        await save(true);
        return true;
    } catch (err) {
        showError(err);
        return false;
    }
}
