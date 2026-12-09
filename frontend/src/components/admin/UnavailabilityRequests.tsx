import { useCallback, useEffect, useState } from "react";
import type { Unavailability, UnavailabilityStatus } from "../../types";
import { decideUnavailability, getUnavailability } from "../../services/unavailabilityService";
import { ApiError } from "../../services/http";
import { showError } from "../../lib/errors";
import { describeRepeat, formatSpan } from "../../lib/unavailability";
import { isBlank } from "../../lib/validation";
import { notifyUnavailabilityChanged } from "../../hooks/usePendingUnavailabilityCount";
import CrudModal from "./CrudModal";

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

/** Instructors' requests to be unavailable, for an admin to approve or reject. Past ones are left out. */
export default function UnavailabilityRequests({ token }: { token: string | null }) {
    const [status, setStatus] = useState<UnavailabilityStatus | "">("pending");
    const [rows, setRows] = useState<Unavailability[]>([]);
    // The request being rejected, and the reason the instructor will be shown.
    const [rejecting, setRejecting] = useState<{ id: number; reason: string } | null>(null);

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

    async function reject() {
        if (!token || !rejecting) return;
        if (isBlank(rejecting.reason)) {
            alert("Tell the instructor why it is rejected.");
            return;
        }
        try {
            await decideUnavailability(token, rejecting.id, { status: "rejected", reason: rejecting.reason.trim() });
        } catch (err) {
            showError(err);
            return;
        }
        setRejecting(null);
        notifyUnavailabilityChanged();
        setRows(await fetchRows());
    }

    async function approve(id: number) {
        if (!token) return;
        try {
            await decideUnavailability(token, id, { status: "approved" });
        } catch (err) {
            // The instructor already teaches in the time: the admin may approve anyway.
            if (!(err instanceof ApiError && err.code === "SESSIONS_DURING_UNAVAILABILITY")) {
                showError(err);
                return;
            }
            if (!confirm(`${err.message}\n\nApprove anyway? Those sessions stay where they are.`)) return;
            try {
                await decideUnavailability(token, id, { status: "approved", ignoreConflicts: true });
            } catch (retryErr) {
                showError(retryErr);
                return;
            }
        }
        notifyUnavailabilityChanged();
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
                                    <td className={cell}>
                                        {formatSpan(new Date(row.startsAt), new Date(row.endsAt))}
                                        {describeRepeat(row) && <div className="text-sm text-gray-600">{describeRepeat(row)}</div>}
                                    </td>
                                    <td className={`${cell} break-words`}>{row.reason ?? ""}</td>
                                    <td className={cell}>
                                        {STATUS_LABEL[row.status]}
                                        {row.rejectionReason && <div className="text-sm text-gray-600 break-words">{row.rejectionReason}</div>}
                                    </td>
                                    <td className="px-2 py-1.5">
                                        <div className="flex justify-end gap-2">
                                            <button
                                                type="button"
                                                disabled={row.status === "approved"}
                                                onClick={() => void approve(row.id)}
                                                className={`${button} bg-indigo-600 text-white hover:bg-indigo-400`}
                                            >
                                                Approve
                                            </button>
                                            <button
                                                type="button"
                                                disabled={row.status === "rejected"}
                                                onClick={() => setRejecting({ id: row.id, reason: "" })}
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
            <CrudModal open={rejecting !== null} onClose={() => setRejecting(null)} onSave={() => void reject()} saveLabel="Reject">
                <h2 className="text-lg font-bold mb-1">Reject time off</h2>
                <p className="text-sm text-gray-600 mb-4">The instructor is shown this reason.</p>
                <textarea
                    aria-label="Reason"
                    autoFocus
                    maxLength={500}
                    value={rejecting?.reason ?? ""}
                    onChange={(e) => setRejecting(prev => prev && { ...prev, reason: e.target.value })}
                    className="border border-gray-200 rounded p-1 w-full h-24"
                />
            </CrudModal>
        </div>
    );
}
