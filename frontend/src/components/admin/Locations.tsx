import { useState } from "react";
import { addLocation, deleteLocation, getLocations, updateLocation } from "../../services/locationService";
import { useCrud } from "../../hooks/useCrud";
import type { CreateLocationBody, Location, LocationForm, UpdateLocationBody } from "../../types";
import { locationFormError } from "../../lib/validation";
import { showError } from "../../lib/errors";
import { showWarnings } from "../../lib/scheduleSave";
import CrudList from "./CrudList";
import CrudModal from "./CrudModal";

const EMPTY_FORM: LocationForm = { name: "", address: "", online: false, isSchool: false, teachFromId: null };

const FIELD = "border border-gray-200 rounded p-1 w-64";

// Stable, so useCrud doesn't refetch on every render. The list isn't paged or searched.
const getAll = (token: string) => getLocations(token);

function toForm(location: Location): LocationForm {
    return {
        name: location.name,
        address: location.address ?? "",
        online: location.online,
        isSchool: location.isSchool,
        teachFromId: location.teachFromId,
    };
}

/** The request body for a form. Fields that don't apply to the kind of location are cleared. */
function toBody(form: LocationForm): CreateLocationBody & UpdateLocationBody {
    const address = form.address.trim();
    return form.online
        ? { name: form.name.trim(), online: true, address: null, isSchool: false, teachFromId: form.teachFromId }
        : { name: form.name.trim(), online: false, address: address || null, isSchool: form.isSchool, teachFromId: null };
}

/** What a row says about travel-time checks for the location. */
function travelStatus(location: Location, locations: Location[]): string {
    if (location.online) {
        const from = locations.find(l => l.id === location.teachFromId);
        return `Taught from ${from ? from.name : "the school"}`;
    }
    if (location.latitude !== null) return "Checked";
    return location.address ? "Address not looked up yet" : "Not checked: no address";
}

export default function Locations({ token }: { token: string | null }) {
    const [form, setForm] = useState<LocationForm>(EMPTY_FORM);
    // null: the modal adds a location; a number: it edits that one; undefined: closed.
    const [editingId, setEditingId] = useState<number | null | undefined>(undefined);

    const { items: locations, refresh, deleteItem } = useCrud<Location, CreateLocationBody, UpdateLocationBody>({
        token,
        getAll,
        create: addLocation,
        update: updateLocation,
        remove: deleteLocation,
    });

    const school = locations.find(location => location.isSchool);
    const places = locations.filter(location => !location.online && location.id !== editingId);

    async function handleSave() {
        if (!token || editingId === undefined) return;
        const problem = locationFormError(form);
        if (problem) {
            alert(problem);
            return;
        }

        try {
            // Called directly rather than through useCrud, to show the answer's warnings.
            const saved = editingId === null
                ? await addLocation(token, toBody(form))
                : await updateLocation(token, editingId, toBody(form));
            showWarnings(saved.warnings);
            setEditingId(undefined);
            await refresh();
        } catch (err) {
            showError(err);
        }
    }

    async function handleDelete(id: number) {
        if (!confirm("Delete this location?")) return;
        try {
            await deleteItem(id);
        } catch (err) {
            showError(err);
        }
    }

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center gap-2 mb-2">
                <h1 className="font-bold text-xl">Locations</h1>
                <button
                    type="button"
                    onClick={() => {
                        setForm(EMPTY_FORM);
                        setEditingId(null);
                    }}
                    className="bg-indigo-600 text-white rounded cursor-pointer hover:bg-indigo-400 px-3 py-1"
                >
                    Add
                </button>
            </div>
            <p className="text-sm text-gray-600 mb-4">
                Travel times between locations come from Digitransit: public transport or walking, whichever is
                quicker, plus 10 minutes to spare. Online sessions count as taught from {school ? school.name : "the school (none is set yet)"},
                unless a location says otherwise.
            </p>
            <div className="flex-1 min-h-0 overflow-y-auto">
                <CrudList<Location>
                    items={locations}
                    getKey={(location) => location.id}
                    renderLabel={(location) => (
                        <>
                            {location.name}
                            {location.isSchool && (
                                <span className="ml-2 rounded bg-indigo-100 px-1.5 text-xs font-medium text-indigo-800">School</span>
                            )}
                        </>
                    )}
                    columns={[
                        { header: "Address", render: (location) => location.online ? "Online" : location.address ?? "—", width: "w-64" },
                        { header: "Travel times", render: (location) => travelStatus(location, locations), width: "w-52" },
                    ]}
                    onEdit={(location) => {
                        setForm(toForm(location));
                        setEditingId(location.id);
                    }}
                    onDelete={handleDelete}
                />
            </div>
            <CrudModal open={editingId !== undefined} onClose={() => setEditingId(undefined)} onSave={handleSave}>
                <h2 className="text-lg font-bold mb-4">{editingId === null ? "Add location" : "Edit location"}</h2>
                <p className="flex justify-between items-center mb-2">
                    <strong>Name</strong>
                    <input
                        value={form.name}
                        onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                        className={FIELD}
                    />
                </p>
                <p className="flex justify-between items-center mb-2">
                    <strong>Online</strong>
                    <span className="w-64">
                        <input
                            type="checkbox"
                            aria-label="Online"
                            checked={form.online}
                            onChange={(e) => setForm(prev => ({ ...prev, online: e.target.checked }))}
                        />
                    </span>
                </p>
                {form.online ? (
                    <p className="flex justify-between items-center mb-2">
                        <strong>Taught from</strong>
                        <select
                            value={form.teachFromId ?? ""}
                            onChange={(e) =>
                                setForm(prev => ({ ...prev, teachFromId: e.target.value ? Number(e.target.value) : null }))
                            }
                            className={FIELD}
                        >
                            <option value="">The school{school ? ` (${school.name})` : ""}</option>
                            {places.filter(place => !place.isSchool).map(place => (
                                <option key={place.id} value={place.id}>{place.name}</option>
                            ))}
                        </select>
                    </p>
                ) : (
                    <>
                        <div className="mb-2">
                            <p className="flex justify-between items-center">
                                <label htmlFor="location-address" className="font-bold">Address</label>
                                <input
                                    id="location-address"
                                    value={form.address}
                                    onChange={(e) => setForm(prev => ({ ...prev, address: e.target.value }))}
                                    placeholder="Kansakoulukatu 3, Helsinki"
                                    aria-describedby="location-address-help"
                                    className={FIELD}
                                />
                            </p>
                            {/* What the backend's lookup accepts: see matchesTypedAddress in backend/src/lib/travel.ts. */}
                            <p id="location-address-help" className="ml-auto mt-1 w-64 text-xs text-gray-600">
                                Street name in Finnish, then the house number. Add the city if it isn&apos;t the
                                school&apos;s; the postcode isn&apos;t needed. Leave empty if there&apos;s no address.
                            </p>
                        </div>
                        <p className="flex justify-between items-center mb-2">
                            <strong>The school</strong>
                            <span className="w-64">
                                <input
                                    type="checkbox"
                                    aria-label="The school"
                                    checked={form.isSchool}
                                    onChange={(e) => setForm(prev => ({ ...prev, isSchool: e.target.checked }))}
                                />
                            </span>
                        </p>
                    </>
                )}
            </CrudModal>
        </div>
    );
}
