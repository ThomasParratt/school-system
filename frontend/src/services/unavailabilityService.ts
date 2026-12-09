import type {
    ApiResponse,
    UnavailabilityDecision,
    UnavailabilityQuery,
    UnavailabilityRequestBody,
} from "../types";
import { apiFetch } from "./http";
import { toQueryString } from "./query";

/** The signed-in instructor's own requests, whatever their status. */
export function getMyUnavailability(token: string | null): Promise<ApiResponse<"/users/me/unavailability", "get">> {
    return apiFetch("/users/me/unavailability", { token });
}

/** Asks for time off; it's pending until an admin decides. */
export function requestUnavailability(
    token: string | null,
    body: UnavailabilityRequestBody
): Promise<ApiResponse<"/users/me/unavailability", "post", 201>> {
    return apiFetch("/users/me/unavailability", { method: "POST", token, body });
}

export function withdrawUnavailability(
    token: string | null,
    id: number
): Promise<ApiResponse<"/users/me/unavailability/{id}", "delete">> {
    return apiFetch(`/users/me/unavailability/${id}`, { method: "DELETE", token });
}

/** Instructors' requests, for admins. Not paged. */
export function getUnavailability(
    token: string | null,
    query: UnavailabilityQuery = {}
): Promise<ApiResponse<"/unavailability", "get">> {
    return apiFetch(`/unavailability${toQueryString(query)}`, { token });
}

export function decideUnavailability(
    token: string | null,
    id: number,
    decision: UnavailabilityDecision
): Promise<ApiResponse<"/unavailability/{id}", "patch">> {
    return apiFetch(`/unavailability/${id}`, { method: "PATCH", token, body: decision });
}
