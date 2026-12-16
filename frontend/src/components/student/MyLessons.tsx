import { useState } from "react";
import type { Course, MyLessonsProps, Session } from "../../types";
import DetailsModal from "../DetailsModal";
import { lessonDetailRows } from "../../lib/lessons";
import LessonList from "../LessonList";
import LessonCourseSelect from "../LessonCourseSelect";
import { useLessonCourse } from "../../hooks/useLessonCourse";
import ScrollArea from "../ScrollArea";

export default function MyLessons({ courses, sessions }: MyLessonsProps) {
    const [selectedSession, setSelectedSession] = useState<Session | null>(null);
    const lessons = useLessonCourse(courses, sessions);

    const getCourseTitle = (courseId: number) =>
        courses.find((course: Course) => course.id === courseId)?.title ?? "";

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center gap-2 mb-6">
                <h1 className="text-xl font-bold shrink-0">My Lessons</h1>
                {courses.length > 1 && (
                    <LessonCourseSelect
                        courses={courses}
                        value={lessons.courseId}
                        onChange={lessons.setCourseId}
                    />
                )}
            </div>
            <ScrollArea>
                <LessonList
                    sessions={lessons.sessions}
                    getCourseTitle={getCourseTitle}
                    renderItem={(session, label) => (
                        <button
                            type="button"
                            onClick={() => setSelectedSession(session)}
                            className="w-full text-left px-2 py-1 rounded cursor-pointer hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                        >
                            {label}
                        </button>
                    )}
                />
            </ScrollArea>
            {selectedSession && (
                <DetailsModal
                    title={getCourseTitle(selectedSession.courseId)}
                    rows={lessonDetailRows(
                        selectedSession,
                        courses.find(course => course.id === selectedSession.courseId)?.instructor
                    )}
                    onClose={() => setSelectedSession(null)}
                />
            )}
        </div>
    );
}