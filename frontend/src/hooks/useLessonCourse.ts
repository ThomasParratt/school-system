import { useState } from "react";
import type { Course, Session } from "../types";

/**
 * The chosen course and the sessions of it. A course that is no longer in the list
 * (e.g. after a refresh) falls back to all courses.
 */
export function useLessonCourse(courses: Course[], sessions: Session[]) {
    const [chosen, setChosen] = useState<number | undefined>(undefined);
    const courseId = courses.some(course => course.id === chosen) ? chosen : undefined;
    const shown = courseId === undefined
        ? sessions
        : sessions.filter(session => session.courseId === courseId);
    return { courseId, setCourseId: setChosen, sessions: shown };
}
