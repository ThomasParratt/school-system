import type { Location, Room } from "../types";
import { usesRooms } from "../lib/rooms";
import LocationSelect from "./LocationSelect";

/** Where a session is taught from, whether it is online, and its room at the school. */
export type SessionPlace = { locationId?: number; roomId?: number | null; online?: boolean };

type Props = SessionPlace & {
    locations: Location[];
    rooms: Room[];
    onChange: (place: { locationId?: number; roomId: number | null; online: boolean }) => void;
};

const ROW = "flex justify-between items-center mb-2";
const FIELD = "border border-gray-200 rounded p-1 w-64";

/**
 * A session form's location picker, its Online box, and its room picker when the
 * location is the school (online or not). Picking a place without rooms clears the room.
 */
export default function SessionPlaceFields({ locations, rooms, locationId, roomId, online = false, onChange }: Props) {
    const needsRoom = usesRooms(locationId, locations);

    return (
        <>
            <p className={ROW}>
                <strong>Location</strong>
                <LocationSelect
                    locations={locations}
                    value={locationId}
                    onChange={(next) =>
                        onChange({ locationId: next, roomId: usesRooms(next, locations) ? roomId ?? null : null, online })
                    }
                />
            </p>
            <p className={ROW}>
                <label htmlFor="session-online" className="font-bold">Online</label>
                <span className="w-64 text-left text-sm text-gray-600">
                    <input
                        id="session-online"
                        type="checkbox"
                        checked={online}
                        onChange={(e) => onChange({ locationId, roomId: roomId ?? null, online: e.target.checked })}
                        className="mr-2"
                    />
                    Taught online from this location
                </span>
            </p>
            {needsRoom && (
                <p className={ROW}>
                    <strong>Room</strong>
                    <select
                        aria-label="Room"
                        value={roomId ?? ""}
                        onChange={(e) => onChange({ locationId, roomId: e.target.value ? Number(e.target.value) : null, online })}
                        className={FIELD}
                    >
                        <option value="" disabled>Select a room</option>
                        {rooms.map(room => (
                            <option key={room.id} value={room.id}>{room.name}</option>
                        ))}
                    </select>
                </p>
            )}
        </>
    );
}
