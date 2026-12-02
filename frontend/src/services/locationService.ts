import type { ApiResponse, CreateLocationBody, UpdateLocationBody } from "../types";
import { apiFetch } from "./http";

/** Every location, by name. Not paged: a school has a handful. */
export function getLocations(token: string | null): Promise<ApiResponse<"/locations", "get">> {
    return apiFetch("/locations", { token });
}

export function addLocation(
    token: string | null,
    location: CreateLocationBody
): Promise<ApiResponse<"/locations", "post", 201>> {
    return apiFetch("/locations", { method: "POST", token, body: location });
}

export function updateLocation(
    token: string | null,
    locationId: number,
    location: UpdateLocationBody
): Promise<ApiResponse<"/locations/{id}", "patch">> {
    return apiFetch(`/locations/${locationId}`, { method: "PATCH", token, body: location });
}

export function deleteLocation(
    token: string | null,
    locationId: number
): Promise<ApiResponse<"/locations/{id}", "delete">> {
    return apiFetch(`/locations/${locationId}`, { method: "DELETE", token });
}
