import { useCallback, useEffect, useState } from "react";
import type { Unavailability, UnavailabilityStatus } from "../../types";
import { decideUnavailability, getUnavailability } from "../../services/unavailabilityService";
import { ApiError } from "../../services/http";
import { showError } from "../../lib/errors";

const FILTERS: { value: UnavailabilityStatus | ""; label: string }[] = [
    { value: "pending", label: "Awaiting approval" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "", label: "All" },
];

const STATUS_LABEL: Record<UnavailabilityStatus, string> = {
    pending: "Awaiting approval",
    approved: "Approved",
    rejected: "Rejected",
};

const DAY: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

/** e.g. "Mon 7 Dec 2026, 12:00–15:00", or "Mon 7 Dec 2026, 12:00 – Wed 9 Dec 2026, 09:00". */
function formatSpan(startsAt: string, endsAt: string): string {
    const start = new Date(startsAt);
    const end = new Date(endsAt);
    const startDay = start.toLocaleDateString([], DAY);
    const endDay = end.toLocaleDateString([], DAY);
    const startTime = start.toLocaleTimeString([], TIME);
    const endTime = end.toLocaleTimeString([], TIME);
    return startDay === endDay
        ? `${startDay}, ${startTime}–${endTime}`
        : `${startDay}, ${startTime} – ${endDay}, ${endTime}`;
}

/** Instructors' requests to be unavailable, for an admin to approve or reject. Past ones are left out. */
export default function UnavailabilityRequests({ token }: { token: string | null }) {
    const [status, setStatus] = useState<UnavailabilityStatus | "">("pending");
    const [rows, setRows] = useState<Unavailability[]>([]);

    const fetchRows = useCallback(async (): Promise<Unavailability[]> => {
        if (!token) return [];
        try {
            const query = { endsAfter: new Date().toISOString(), ...(status && { status }) };
            return (await getUnavailability(token, query)).data;
        } catch (err) {
            showError(err);
            return [];
        }
    }, [token, status]);

    useEffect(() => {
        let cancelled = false;
        void fetchRows().then(next => {
            if (!cancelled) setRows(next);
        });
        return () => {
            cancelled = true;
        };
    }, [fetchRows]);

    async function decide(id: number, decision: "approved" | "rejected") {
        if (!token) return;
        try {
            await decideUnavailability(token, id, { status: decision });
        } catch (err) {
            // The instructor already teaches in the time: the admin may approve anyway.
            if (!(err instanceof ApiError && err.code === "SESSIONS_DURING_UNAVAILABILITY")) {
                showError(err);
                return;
            }
            if (!confirm(`${err.message}\n\nApprove anyway? Those sessions stay where they are.`)) return;
            try {
                await decideUnavailability(token, id, { status: decision, ignoreConflicts: true });
            } catch (retryErr) {
                showError(retryErr);
                return;
            }
        }
        setRows(await fetchRows());
    }

    const cell = "px-2 py-1.5 min-w-0";
    const button = "px-2 py-0.5 rounded text-sm cursor-pointer disabled:opacity-40 disabled:cursor-default";

    return (
        <div className="flex flex-col min-h-0">
            <div className="flex justify-between items-center gap-2 mb-2">
                <h2 className="font-bold text-xl">Unavailability</h2>
                <select
                    aria-label="Status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as UnavailabilityStatus | "")}
                    className="w-48 rounded border border-gray-200 p-1"
                >
                    {FILTERS.map(f => <option key={f.label} value={f.value}>{f.label}</option>)}
                </select>
            </div>
            <p className="text-sm text-gray-600 mb-4">
                Time instructors have asked not to teach, from now on. Once approved, sessions
                can't be booked for them in it unless you save anyway.
            </p>
            <div className="min-h-0 overflow-y-auto">
                {rows.length === 0 ? (
                    <p className="text-gray-500">Nothing to show.</p>
                ) : (
                    <table className="w-full table-fixed border-collapse text-left">
                        <thead className="sticky top-0 bg-gray-100">
                            <tr className="border-b border-gray-300 text-sm text-gray-600">
                                <th className={`${cell} font-semibold w-40`}>Instructor</th>
                                <th className={`${cell} font-semibold`}>When</th>
                                <th className={`${cell} font-semibold`}>Reason</th>
                                <th className={`${cell} font-semibold w-36`}>Status</th>
                                <th className="w-40"><span className="sr-only">Actions</span></th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(row => (
                                <tr key={row.id} className="odd:bg-white/60 hover:bg-indigo-50 align-top">
                                    <td className={`${cell} truncate`}>{row.instructor.secondName}, {row.instructor.firstName}</td>
                                    <td className={cell}>{formatSpan(row.startsAt, row.endsAt)}</td>
                                    <td className={`${cell} break-words`}>{row.reason ?? ""}</td>
                                    <td className={cell}>{STATUS_LABEL[row.status]}</td>
                                    <td className="px-2 py-1.5">
                                        <div className="flex justify-end gap-2">
                                            <button
                                                type="button"
                                                disabled={row.status === "approved"}
                                                onClick={() => void decide(row.id, "approved")}
                                                className={`${button} bg-indigo-600 text-white hover:bg-indigo-400`}
                                            >
                                                Approve
                                            </button>
                                            <button
                                                type="button"
                                                disabled={row.status === "rejected"}
                                                onClick={() => void decide(row.id, "rejected")}
                                                className={`${button} bg-red-600 text-white hover:bg-red-400`}
                                            >
                                                Reject
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}
