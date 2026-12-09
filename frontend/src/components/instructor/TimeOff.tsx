import type { Unavailability, UnavailabilityRepeat } from "../../types";
import type { TimeOffDraft } from "../../hooks/useMyUnavailability";
import {
    acknowledgeRejection,
    removeUnavailability,
    requestUnavailability,
    unblockUnavailability,
} from "../../services/unavailabilityService";
import CrudModal from "../admin/CrudModal";
import { showError } from "../../lib/errors";
import { isBlank } from "../../lib/validation";
import { toLocalInput } from "../../lib/calendar";
import { describeBlock, formatSpan } from "../../lib/unavailability";

// The instructor's time off: asking for it, unblocking it, and hearing why an admin
// rejected it.

const FIELD = "border border-gray-200 rounded p-1 w-64";

/** Asks for time off. Closed when `draft` is null. */
export function TimeOffForm({ token, draft, onChange, onClose, onSaved }: {
    token: string | null;
    draft: TimeOffDraft | null;
    onChange: (draft: TimeOffDraft) => void;
    onClose: () => void;
    onSaved: () => Promise<void>;
}) {
    const set = (fields: Partial<TimeOffDraft>) => draft && onChange({ ...draft, ...fields });

    async function save() {
        if (!token || !draft) return;
        const startsAt = new Date(draft.startsAt);
        const endsAt = new Date(draft.endsAt);
        if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
            alert("Enter when the time off starts and ends.");
            return;
        }
        if (startsAt < new Date()) {
            alert("Time in the past can't be blocked.");
            return;
        }
        if (endsAt <= startsAt) {
            alert("The end must be after the start.");
            return;
        }
        if (draft.repeat !== "none" && draft.until && draft.until < draft.startsAt.slice(0, 10)) {
            alert("The last day can't be before the first.");
            return;
        }

        try {
            await requestUnavailability(token, {
                startsAt: startsAt.toISOString(),
                endsAt: endsAt.toISOString(),
                repeat: draft.repeat,
                repeatUntil: draft.repeat !== "none" && draft.until ? draft.until : null,
                reason: isBlank(draft.reason) ? null : draft.reason.trim(),
            });
        } catch (err) {
            showError(err);
            return;
        }
        onClose();
        await onSaved();
    }

    const now = toLocalInput(new Date());
    return (
        <CrudModal open={draft !== null} onClose={onClose} onSave={() => void save()} saveLabel="Ask for approval">
            <h2 className="text-lg font-bold mb-1">Mark unavailable</h2>
            <p className="text-sm text-gray-600 mb-4">
                Once an admin approves it, no sessions can be booked for you in this time.
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>From</strong>
                <input type="datetime-local" min={now} value={draft?.startsAt ?? ""}
                    onChange={(e) => set({ startsAt: e.target.value })} className={FIELD} />
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>Until</strong>
                <input type="datetime-local" min={draft?.startsAt || now} value={draft?.endsAt ?? ""}
                    onChange={(e) => set({ endsAt: e.target.value })} className={FIELD} />
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>Repeat</strong>
                <select value={draft?.repeat ?? "none"} className={FIELD}
                    onChange={(e) => set({ repeat: e.target.value as UnavailabilityRepeat })}>
                    <option value="none">Doesn't repeat</option>
                    <option value="daily">Every day</option>
                    <option value="weekly">Every week</option>
                </select>
            </p>
            {draft?.repeat !== "none" && (
                <p className="flex justify-between items-center mb-2">
                    <strong>Last day</strong>
                    <span className="w-64 flex items-center gap-2">
                        <input type="date" min={draft?.startsAt.slice(0, 10)} value={draft?.until ?? ""}
                            onChange={(e) => set({ until: e.target.value })}
                            className="border border-gray-200 rounded p-1 flex-1" />
                        {!draft?.until && <span className="text-sm text-gray-500">No end</span>}
                    </span>
                </p>
            )}
            <p className="flex justify-between items-center mb-2">
                <strong>Reason</strong>
                <input value={draft?.reason ?? ""} maxLength={500} placeholder="Optional"
                    onChange={(e) => set({ reason: e.target.value })} className={FIELD} />
            </p>
        </CrudModal>
    );
}

const STATUS_TEXT: Record<Unavailability["status"], string> = {
    pending: "Awaiting an admin's approval.",
    approved: "Approved: no sessions can be booked for you in this time.",
    rejected: "Rejected: sessions can still be booked in this time.",
};

const ACTION = "text-left px-3 py-1.5 rounded border border-gray-200 hover:bg-indigo-50 cursor-pointer";

/** One occurrence of a block, clicked on the calendar, with ways to unblock it. */
export function TimeOffDetails({ token, block, occurrence, onClose, onChanged }: {
    token: string | null;
    block: Unavailability | null;
    /** The occurrence's start, as the API counts it. */
    occurrence: string | null;
    onClose: () => void;
    onChanged: () => Promise<void>;
}) {
    async function act(change: () => Promise<unknown>) {
        try {
            await change();
        } catch (err) {
            showError(err);
            return;
        }
        onClose();
        await onChanged();
    }

    if (!block || !occurrence) return null;
    const start = new Date(occurrence);
    const end = new Date(start.getTime() + new Date(block.endsAt).getTime() - new Date(block.startsAt).getTime());
    const repeats = block.repeat !== "none";
    // A rejected request blocks nothing; it can only be cleared away.
    const verb = block.status === "rejected" ? "Remove" : "Unblock";

    return (
        <CrudModal open onClose={onClose}>
            <h2 className="text-lg font-bold mb-1">Unavailable</h2>
            <p className="mb-1">{formatSpan(start, end)}</p>
            {repeats && <p className="text-sm text-gray-600 mb-1">Part of: {describeBlock(block)}</p>}
            {block.reason && <p className="text-sm text-gray-600 mb-1">Your reason: {block.reason}</p>}
            <p className="text-sm mb-1">{STATUS_TEXT[block.status]}</p>
            {block.rejectionReason && <p className="text-sm text-red-700 mb-1">Why: {block.rejectionReason}</p>}
            <div className="flex flex-col gap-2 mt-4">
                {repeats && (
                    <>
                        <button type="button" className={ACTION}
                            onClick={() => void act(() => unblockUnavailability(token, block.id, { occurrence, scope: "occurrence" }))}>
                            {verb} this one only
                        </button>
                        <button type="button" className={ACTION}
                            onClick={() => void act(() => unblockUnavailability(token, block.id, { occurrence, scope: "following" }))}>
                            {verb} this one and every later one
                        </button>
                    </>
                )}
                <button type="button" className={ACTION}
                    onClick={() => void act(() => removeUnavailability(token, block.id))}>
                    {repeats ? `${verb} all of it` : verb}
                </button>
            </div>
        </CrudModal>
    );
}

/** Requests an admin rejected that the instructor hasn't dismissed yet, with the admin's reason. */
export function RejectionNotices({ token, rows, onChanged }: {
    token: string | null;
    rows: Unavailability[];
    onChanged: () => Promise<void>;
}) {
    const unread = rows.filter(row => row.status === "rejected" && !row.rejectionAcknowledged);
    if (unread.length === 0) return null;

    async function dismiss(id: number) {
        try {
            await acknowledgeRejection(token, id);
        } catch (err) {
            showError(err);
        }
        await onChanged();
    }

    return (
        <div role="status" className="mb-2 flex flex-col gap-1">
            {unread.map(row => (
                <div key={row.id} className="flex items-start justify-between gap-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-sm">
                    <p>
                        <strong>Time off rejected:</strong> {describeBlock(row)}.{" "}
                        <span>Reason: {row.rejectionReason}</span>
                    </p>
                    <button type="button" onClick={() => void dismiss(row.id)}
                        className="shrink-0 rounded px-2 py-0.5 bg-white border border-red-300 hover:bg-red-100 cursor-pointer">
                        OK
                    </button>
                </div>
            ))}
        </div>
    );
}
