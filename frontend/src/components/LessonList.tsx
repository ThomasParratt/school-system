import type { ReactNode } from "react";
import type { Session } from "../types";
import { formatLessonStart, splitLessons } from "../lib/lessons";

type Props = {
    sessions: Session[];
    getCourseTitle: (courseId: number) => string;
    /** Wraps a lesson's label, e.g. in a button, and adds any controls next to it. */
    renderItem: (session: Session, label: ReactNode) => ReactNode;
};

function LessonLabel({ title, startsAt, isNext }: { title: string; startsAt: string; isNext?: boolean }) {
    return (
        <span className="block min-w-0">
            <span className="flex items-center gap-2">
                <span className="truncate font-medium" title={title}>{title}</span>
                {isNext && (
                    <span className="shrink-0 rounded bg-indigo-100 px-1.5 text-xs font-medium text-indigo-800">
                        Next
                    </span>
                )}
            </span>
            <span className="block text-sm text-gray-600 whitespace-nowrap">
                {formatLessonStart(startsAt)}
            </span>
        </span>
    );
}

/** Upcoming lessons first, soonest at the top, with past lessons in a collapsed section. */
export default function LessonList({ sessions, getCourseTitle, renderItem }: Props) {
    const { upcoming, past } = splitLessons(sessions);

    const renderLessons = (list: Session[], highlightFirst: boolean) => (
        <ol>
            {list.map((session, i) => (
                <li
                    key={session.id}
                    className={`mb-1 rounded ${highlightFirst && i === 0 ? "bg-indigo-50 ring-1 ring-inset ring-indigo-200" : ""}`}
                >
                    {renderItem(
                        session,
                        <LessonLabel
                            title={getCourseTitle(session.courseId)}
                            startsAt={session.startsAt}
                            isNext={highlightFirst && i === 0}
                        />
                    )}
                </li>
            ))}
        </ol>
    );

    return (
        <>
            {upcoming.length > 0
                ? renderLessons(upcoming, true)
                : <p className="text-sm text-gray-600">No upcoming lessons.</p>}
            {past.length > 0 && (
                <details className="mt-4">
                    <summary className="cursor-pointer text-sm font-medium text-gray-700 rounded focus-visible:outline-2 focus-visible:outline-indigo-600">
                        Past lessons ({past.length})
                    </summary>
                    <div className="mt-2 text-gray-700">{renderLessons(past, false)}</div>
                </details>
            )}
        </>
    );
}
