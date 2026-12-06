import type { AttendanceStatus } from "../types";
import type { Attendance } from "../hooks/useAttendance";

const OPTIONS: { status: AttendanceStatus; label: string }[] = [
    { status: "present", label: "Present" },
    { status: "absent", label: "Absent" },
    { status: "cancelled_too_late", label: "Cancelled too late" },
];

/**
 * The session pop-up's attendance section: a row per enrolled student with a tick box
 * per option. Ticking one unticks the others; unticking leaves the student unmarked.
 */
export default function AttendanceFields({ register, marks, setMark }: Attendance) {
    return (
        <fieldset className="mb-3">
            <legend className="font-bold mb-1">Attendance</legend>
            {register === null ? (
                <p className="text-sm text-gray-600">Loading…</p>
            ) : register.length === 0 ? (
                <p className="text-sm text-gray-600">No students are enrolled in this course.</p>
            ) : (
                <div className="max-h-56 overflow-y-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-gray-600">
                                <th className="text-left font-medium pb-1">Student</th>
                                {OPTIONS.map(({ status, label }) => (
                                    <th key={status} scope="col" className="font-medium pb-1 px-1 w-16 leading-tight">
                                        {label}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {register.map(({ student }) => {
                                const name = `${student.firstName} ${student.secondName}`;
                                return (
                                    <tr key={student.id} className="border-t border-gray-100">
                                        <th scope="row" className="text-left font-normal py-1 truncate max-w-0 w-full" title={name}>
                                            {name}
                                        </th>
                                        {OPTIONS.map(({ status, label }) => (
                                            <td key={status} className="text-center py-1">
                                                <input
                                                    type="checkbox"
                                                    aria-label={`${name}: ${label}`}
                                                    checked={marks[student.id] === status}
                                                    onChange={(e) => setMark(student.id, e.target.checked ? status : null)}
                                                    className="w-4 h-4 cursor-pointer accent-indigo-600"
                                                />
                                            </td>
                                        ))}
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}
        </fieldset>
    );
}
