import { useState } from "react";
import type { Course, MyLessonsProps, Session } from "../../types";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import LessonList from "../LessonList";
import ScrollArea from "../ScrollArea";

export default function MyLessons({ courses, sessions }: MyLessonsProps) {
    const [selectedSession, setSelectedSession] = useState<Session | null>(null);
    useEscapeKey(selectedSession !== null, () => setSelectedSession(null));

    const getCourseTitle = (courseId: number) =>
        courses.find((course: Course) => course.id === courseId)?.title ?? "";

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-bold">My Lessons</h1>
            </div>
            <ScrollArea>
                <LessonList
                    sessions={sessions}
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
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setSelectedSession(null)}>
                    <div className="bg-white p-6 rounded shadow-lg w-[420px] relative" onClick={(e) => e.stopPropagation()}>
                    
                        <button
                            type="button"
                            aria-label="Close"
                            onClick={() => setSelectedSession(null)}
                            className="absolute top-2 right-3 text-gray-500 hover:text-black"
                        >
                            ✕
                        </button>

                        <h2 className="text-lg font-bold mb-4">
                            {getCourseTitle(selectedSession.courseId)}
                        </h2>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Location</strong>
                            <div>{selectedSession.location}</div>
                        </div>
                        {selectedSession.online && (
                            <div className="flex justify-between items-center mb-2">
                                <strong>Online</strong>
                                <div>Yes, join online</div>
                            </div>
                        )}
                        {selectedSession.room && (
                            <div className="flex justify-between items-center mb-2">
                                <strong>Room</strong>
                                <div>{selectedSession.room}</div>
                            </div>
                        )}
                        <div className="flex justify-between items-center mb-2">
                            <strong>Content</strong>
                            <div>{selectedSession.content}</div>
                        </div>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Homework</strong>
                            <div>{selectedSession.homework}</div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}