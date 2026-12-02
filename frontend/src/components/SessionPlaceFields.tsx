import type { Location, Room } from "../types";
import { usesRooms } from "../lib/rooms";
import LocationSelect from "./LocationSelect";

export type SessionPlace = { locationId?: number; roomId?: number | null };

type Props = SessionPlace & {
    locations: Location[];
    rooms: Room[];
    onChange: (place: { locationId?: number; roomId: number | null }) => void;
};

const ROW = "flex justify-between items-center mb-2";
const FIELD = "border border-gray-200 rounded p-1 w-64";

/**
 * A session form's location picker, and its room picker when the location is the
 * school or an online location taught from it. Picking a place without rooms clears
 * the room.
 */
export default function SessionPlaceFields({ locations, rooms, locationId, roomId, onChange }: Props) {
    const needsRoom = usesRooms(locationId, locations);

    return (
        <>
            <p className={ROW}>
                <strong>Location</strong>
                <LocationSelect
                    locations={locations}
                    value={locationId}
                    onChange={(next) => onChange({ locationId: next, roomId: usesRooms(next, locations) ? roomId ?? null : null })}
                />
            </p>
            {needsRoom && (
                <p className={ROW}>
                    <strong>Room</strong>
                    <select
                        aria-label="Room"
                        value={roomId ?? ""}
                        onChange={(e) => onChange({ locationId, roomId: e.target.value ? Number(e.target.value) : null })}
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
