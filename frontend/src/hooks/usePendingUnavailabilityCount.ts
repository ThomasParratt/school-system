import { useCallback, useEffect, useState } from "react";
import { getPendingUnavailabilityCount } from "../services/unavailabilityService";

const CHANGED = "unavailability-changed";
/** How often to look for new requests from instructors. */
const POLL_MS = 60 * 1000;

/** Tells the header's badge that a request was decided, so it counts again now. */
export function notifyUnavailabilityChanged(): void {
    window.dispatchEvent(new Event(CHANGED));
}

/** How many requests await an admin's decision, kept up to date. */
export function usePendingUnavailabilityCount(token: string | null): number {
    const [count, setCount] = useState(0);

    const refresh = useCallback(async () => {
        if (!token) return;
        try {
            setCount((await getPendingUnavailabilityCount(token)).data.count);
        } catch (err) {
            console.error("Failed to count pending unavailability", err);
        }
    }, [token]);

    useEffect(() => {
        const timeout = window.setTimeout(() => void refresh(), 0);
        const interval = window.setInterval(() => void refresh(), POLL_MS);
        const onChanged = () => void refresh();
        window.addEventListener(CHANGED, onChanged);
        return () => {
            window.clearTimeout(timeout);
            window.clearInterval(interval);
            window.removeEventListener(CHANGED, onChanged);
        };
    }, [refresh]);

    return count;
}
