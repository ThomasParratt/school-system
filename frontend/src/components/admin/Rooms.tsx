import { useState } from "react";
import { addRoom, deleteRoom, getRooms, updateRoom } from "../../services/roomService";
import { useCrud } from "../../hooks/useCrud";
import type { CreateRoomBody, Room, UpdateRoomBody } from "../../types";
import { isBlank } from "../../lib/validation";
import { showError } from "../../lib/errors";
import CrudList from "./CrudList";
import CrudModal from "./CrudModal";

type RoomForm = { name: string; sortOrder: string };

const EMPTY_FORM: RoomForm = { name: "", sortOrder: "" };
const FIELD = "border border-gray-200 rounded p-1 w-64";

// Stable, so useCrud doesn't refetch on every render.
const getAll = (token: string) => getRooms(token);

function toBody(form: RoomForm): CreateRoomBody {
    const sortOrder = form.sortOrder.trim() === "" ? undefined : Number(form.sortOrder);
    return { name: form.name.trim(), ...(sortOrder !== undefined && { sortOrder }) };
}

/** The school's rooms: sessions there are booked into one. */
export default function Rooms({ token }: { token: string | null }) {
    const [form, setForm] = useState<RoomForm>(EMPTY_FORM);
    // null: the modal adds a room; a number: it edits that one; undefined: closed.
    const [editingId, setEditingId] = useState<number | null | undefined>(undefined);

    const { items: rooms, addItem, updateItem, deleteItem } = useCrud<Room, CreateRoomBody, UpdateRoomBody>({
        token,
        getAll,
        create: addRoom,
        update: updateRoom,
        remove: deleteRoom,
    });

    async function handleSave() {
        if (editingId === undefined) return;
        if (isBlank(form.name)) {
            alert("Please enter a name.");
            return;
        }
        const sortOrder = form.sortOrder.trim();
        if (sortOrder !== "" && !/^\d+$/.test(sortOrder)) {
            alert("The order must be a whole number, 0 or more.");
            return;
        }

        try {
            if (editingId === null) await addItem(toBody(form));
            else await updateItem(editingId, toBody(form));
            setEditingId(undefined);
        } catch (err) {
            showError(err);
        }
    }

    async function handleDelete(id: number) {
        if (!confirm("Delete this room?")) return;
        try {
            await deleteItem(id);
        } catch (err) {
            showError(err);
        }
    }

    return (
        <div className="flex flex-col min-h-0">
            <div className="flex justify-between items-center gap-2 mb-2">
                <h2 className="font-bold text-xl">Rooms at the school</h2>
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
                Sessions at the school, and online sessions taught from it, are booked into a room. The room
                schedule shows them in this order.
            </p>
            <div className="min-h-0 overflow-y-auto">
                <CrudList<Room>
                    items={rooms}
                    getKey={(room) => room.id}
                    renderLabel={(room) => room.name}
                    columns={[{ header: "Order", render: (room) => room.sortOrder, width: "w-24" }]}
                    onEdit={(room) => {
                        setForm({ name: room.name, sortOrder: String(room.sortOrder) });
                        setEditingId(room.id);
                    }}
                    onDelete={handleDelete}
                />
            </div>
            <CrudModal open={editingId !== undefined} onClose={() => setEditingId(undefined)} onSave={handleSave}>
                <h2 className="text-lg font-bold mb-4">{editingId === null ? "Add room" : "Edit room"}</h2>
                <p className="flex justify-between items-center mb-2">
                    <strong>Name</strong>
                    <input
                        value={form.name}
                        onChange={(e) => setForm(prev => ({ ...prev, name: e.target.value }))}
                        className={FIELD}
                    />
                </p>
                <p className="flex justify-between items-center mb-2">
                    <strong>Order</strong>
                    <input
                        type="number"
                        min={0}
                        value={form.sortOrder}
                        onChange={(e) => setForm(prev => ({ ...prev, sortOrder: e.target.value }))}
                        placeholder="0"
                        className={FIELD}
                    />
                </p>
            </CrudModal>
        </div>
    );
}
