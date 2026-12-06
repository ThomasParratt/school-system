import { useEffect, useState } from "react";
import type { AttendanceEntry, AttendanceStatus } from "../types";
import { getAttendance, updateAttendance } from "../services/sessionService";
import { showError } from "../lib/errors";

export type Attendance = {
    /** The session's register as saved; null while loading or with no session. */
    register: AttendanceEntry[] | null;
    /** Each student's mark as the user has set it, by student id. */
    marks: Record<number, AttendanceStatus | null>;
    setMark: (studentId: number, status: AttendanceStatus | null) => void;
    /** Saves the marks the user changed. Answers false (after alerting) when that fails. */
    save: () => Promise<boolean>;
};

/**
 * The attendance register of a session open in a pop-up, loaded when sessionId is set.
 * mine: the instructor's own session (/users/me/...), rather than the admin's.
 */
export function useAttendance(token: string | null, sessionId: number | undefined, mine: boolean): Attendance {
    // Kept with the session they belong to, so another session's register never shows.
    const [loaded, setLoaded] = useState<{ sessionId: number; register: AttendanceEntry[] } | null>(null);
    const [edited, setEdited] = useState<{ sessionId: number; marks: Record<number, AttendanceStatus | null> } | null>(null);

    const register = loaded && loaded.sessionId === sessionId ? loaded.register : null;
    const marks = edited && edited.sessionId === sessionId
        ? edited.marks
        : Object.fromEntries((register ?? []).map(e => [e.student.id, e.status]));

    useEffect(() => {
        if (!token || sessionId === undefined) return;
        let current = true;
        getAttendance(token, sessionId, mine)
            .then(res => {
                if (current) setLoaded({ sessionId, register: res.data });
            })
            .catch(err => {
                if (current) showError(err);
            });
        return () => {
            current = false;
            // Closing the pop-up drops unsaved ticks and the register: reopened, it starts afresh.
            setLoaded(null);
            setEdited(null);
        };
    }, [token, sessionId, mine]);

    async function save(): Promise<boolean> {
        if (!token || sessionId === undefined || !register) return true;
        const records = register
            .filter(e => (marks[e.student.id] ?? null) !== e.status)
            .map(e => ({ studentId: e.student.id, status: marks[e.student.id] ?? null }));
        if (records.length === 0) return true;
        try {
            const res = await updateAttendance(token, sessionId, mine, { records });
            setLoaded({ sessionId, register: res.data });
            setEdited(null);
            return true;
        } catch (err) {
            showError(err);
            return false;
        }
    }

    return {
        register,
        marks,
        setMark: (studentId, status) => {
            if (sessionId !== undefined) setEdited({ sessionId, marks: { ...marks, [studentId]: status } });
        },
        save,
    };
}
