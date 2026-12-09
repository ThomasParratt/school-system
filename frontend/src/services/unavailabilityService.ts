import type {
    ApiResponse,
    UnavailabilityDecision,
    UnavailabilityQuery,
    UnavailabilityRequestBody,
    UnblockBody,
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

/** Removes a whole block. */
export function removeUnavailability(
    token: string | null,
    id: number
): Promise<ApiResponse<"/users/me/unavailability/{id}", "delete">> {
    return apiFetch(`/users/me/unavailability/${id}`, { method: "DELETE", token });
}

/** Frees one occurrence, or it and those after it. Answers null when nothing of the block is left. */
export function unblockUnavailability(
    token: string | null,
    id: number,
    body: UnblockBody
): Promise<ApiResponse<"/users/me/unavailability/{id}/unblock", "post">> {
    return apiFetch(`/users/me/unavailability/${id}/unblock`, { method: "POST", token, body });
}

/** Dismisses the notice that a request was rejected. */
export function acknowledgeRejection(
    token: string | null,
    id: number
): Promise<ApiResponse<"/users/me/unavailability/{id}/acknowledge", "post">> {
    return apiFetch(`/users/me/unavailability/${id}/acknowledge`, { method: "POST", token });
}

/** Instructors' requests, for admins. Not paged. */
export function getUnavailability(
    token: string | null,
    query: UnavailabilityQuery = {}
): Promise<ApiResponse<"/unavailability", "get">> {
    return apiFetch(`/unavailability${toQueryString(query)}`, { token });
}

/** Requests awaiting a decision, for the badge on the Unavailability tab. */
export function getPendingUnavailabilityCount(token: string | null): Promise<ApiResponse<"/unavailability/pending-count", "get">> {
    return apiFetch("/unavailability/pending-count", { token });
}

export function decideUnavailability(
    token: string | null,
    id: number,
    decision: UnavailabilityDecision
): Promise<ApiResponse<"/unavailability/{id}", "patch">> {
    return apiFetch(`/unavailability/${id}`, { method: "PATCH", token, body: decision });
}
