import { useCallback, useEffect, useState } from "react";
import type { Unavailability, UnavailabilityRepeat } from "../types";
import { getMyUnavailability } from "../services/unavailabilityService";
import { toLocalInput } from "../lib/calendar";

/** The signed-in instructor's time off, whatever its status. */
export function useMyUnavailability(token: string | null) {
    const [rows, setRows] = useState<Unavailability[]>([]);

    const fetchRows = useCallback(async (): Promise<Unavailability[]> => {
        if (!token) return [];
        try {
            return (await getMyUnavailability(token)).data;
        } catch (err) {
            console.error("Failed to load unavailability", err);
            return [];
        }
    }, [token]);

    useEffect(() => {
        let cancelled = false;
        void fetchRows().then(next => {
            if (!cancelled) setRows(next);
        });
        return () => {
            cancelled = true;
        };
    }, [fetchRows]);

    return { rows, reload: async () => setRows(await fetchRows()) };
}

/** The request form; times are datetime-local values and until a date input value, in local time. */
export type TimeOffDraft = { startsAt: string; endsAt: string; repeat: UnavailabilityRepeat; until: string; reason: string };

export function newDraft(start: Date, end: Date): TimeOffDraft {
    return { startsAt: toLocalInput(start), endsAt: toLocalInput(end), repeat: "none", until: "", reason: "" };
}

