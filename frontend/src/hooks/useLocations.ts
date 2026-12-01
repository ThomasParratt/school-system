import { useCallback, useEffect, useState } from "react";
import { getLocations } from "../services/locationService";
import type { Location } from "../types";

/** Every location, for a session's location picker. `refresh` fetches them again. */
export function useLocations(token: string | null) {
    const [locations, setLocations] = useState<Location[]>([]);

    const refresh = useCallback(async () => {
        if (!token) return;
        setLocations((await getLocations(token)).data);
    }, [token]);

    useEffect(() => {
        if (!token) return;
        let stale = false;
        getLocations(token)
            .then(res => { if (!stale) setLocations(res.data); })
            .catch(console.error);
        return () => { stale = true; };
    }, [token]);

    return { locations, refresh };
}
