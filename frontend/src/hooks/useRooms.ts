import { useEffect, useState } from "react";
import { getRooms } from "../services/roomService";
import type { Room } from "../types";

/** The school's rooms, for a session's room picker and the room schedule. */
export function useRooms(token: string | null) {
    const [rooms, setRooms] = useState<Room[]>([]);

    useEffect(() => {
        if (!token) return;
        let stale = false;
        getRooms(token)
            .then(res => { if (!stale) setRooms(res.data); })
            .catch(console.error);
        return () => { stale = true; };
    }, [token]);

    return rooms;
}
