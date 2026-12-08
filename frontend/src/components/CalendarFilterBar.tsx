import { Fragment } from "react";
import type { FilterGroup, FilterKind } from "../lib/calendarFilter";

const NOUNS: Record<FilterKind, [string, string]> = {
    instructor: ["instructor", "instructors"],
    student: ["student", "students"],
    course: ["course", "courses"],
};

type CalendarFilterBarProps = {
    groups: FilterGroup[];
    /** No session passes the filter, so the bar says so rather than leave a blank calendar. */
    empty?: boolean;
    /** The calendar only knows the sessions in the dates it shows (the admin's fetches by range). */
    emptyInView?: boolean;
    onClear: () => void;
};

/**
 * Above a dashboard calendar while rows are selected in its boxes: what the calendar
 * is narrowed to, as a sentence that shows how the filter combines rows ("or" between
 * rows of one box, "and" between boxes), and a link that clears the selection.
 * Renders nothing otherwise.
 */
export default function CalendarFilterBar({ groups, empty = false, emptyInView = false, onClear }: CalendarFilterBarProps) {
    if (groups.length === 0) return null;

    const plain = groups
        .map(g => `${NOUNS[g.kind][g.labels.length > 1 ? 1 : 0]} ${g.labels.join(" or ")}`)
        .join(" and ");

    const emptyMessage =
        `No sessions${emptyInView ? " in the dates shown" : ""} match` +
        (groups.length > 1 ? " all of these together. Rows in different boxes narrow each other." : ".");

    return (
        <div className="mb-2 text-sm text-gray-700 min-w-0" aria-live="polite">
            <div className="flex items-center gap-2 min-w-0">
                <span className="min-w-0 truncate" title={`Showing sessions for ${plain}`}>
                    Showing sessions for{" "}
                    {groups.map((group, g) => (
                        <Fragment key={group.kind}>
                            {g > 0 && <em className="font-semibold text-indigo-700"> and </em>}
                            {NOUNS[group.kind][group.labels.length > 1 ? 1 : 0]}{" "}
                            {group.labels.map((label, i) => (
                                <Fragment key={label + i}>
                                    {i > 0 && <em className="text-indigo-700"> or </em>}
                                    <strong>{label}</strong>
                                </Fragment>
                            ))}
                        </Fragment>
                    ))}
                </span>
                <button
                    type="button"
                    onClick={onClear}
                    className="shrink-0 text-indigo-700 underline cursor-pointer hover:text-indigo-500 rounded focus-visible:outline-2 focus-visible:outline-indigo-600"
                >
                    Clear filter
                </button>
            </div>
            {empty && <p className="mt-1 text-amber-800">{emptyMessage}</p>}
        </div>
    );
}
