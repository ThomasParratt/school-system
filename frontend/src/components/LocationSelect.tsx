import type { Location } from "../types";

type Props = {
    locations: Location[];
    value: number | undefined;
    onChange: (locationId: number | undefined) => void;
    className?: string;
};

/** A picker for a session's location. Admins manage the list on the Locations tab. */
export default function LocationSelect({ locations, value, onChange, className = "border border-gray-200 rounded p-1 w-64" }: Props) {
    return (
        <select
            aria-label="Location"
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}
            className={className}
        >
            <option value="" disabled>Select a location</option>
            {locations.map(location => (
                <option key={location.id} value={location.id}>
                    {location.name}
                </option>
            ))}
        </select>
    );
}
