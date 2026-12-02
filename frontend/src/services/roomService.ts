import type { ApiResponse, CreateRoomBody, UpdateRoomBody } from "../types";
import { apiFetch } from "./http";

/** The school's rooms, in the room schedule's order. Not paged. */
export function getRooms(token: string | null): Promise<ApiResponse<"/rooms", "get">> {
    return apiFetch("/rooms", { token });
}

export function addRoom(token: string | null, room: CreateRoomBody): Promise<ApiResponse<"/rooms", "post", 201>> {
    return apiFetch("/rooms", { method: "POST", token, body: room });
}

export function updateRoom(
    token: string | null,
    roomId: number,
    room: UpdateRoomBody
): Promise<ApiResponse<"/rooms/{id}", "patch">> {
    return apiFetch(`/rooms/${roomId}`, { method: "PATCH", token, body: room });
}

export function deleteRoom(token: string | null, roomId: number): Promise<ApiResponse<"/rooms/{id}", "delete">> {
    return apiFetch(`/rooms/${roomId}`, { method: "DELETE", token });
}
