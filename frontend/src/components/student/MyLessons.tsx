import { useState } from "react";
import type { Course, MyLessonsProps, Session } from "../../types";
import { useEscapeKey } from "../../hooks/useEscapeKey";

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
            <div className="flex-1 min-h-0 overflow-y-auto">
                <ol>
                    {[...sessions]
                        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
                        .map(session => (
                            <li key={session.id} className="mb-1">
                                <button
                                    type="button"
                                    onClick={() => setSelectedSession(session)}
                                    className="w-full text-left flex items-center gap-4 px-2 py-1 rounded cursor-pointer hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                                >
                                    <span>{getCourseTitle(session.courseId)}</span>
                                    <span>
                                        {new Date(session.startsAt).toLocaleString("en-GB", {
                                            dateStyle: "short",
                                            timeStyle: "short",
                                            hour12: false,
                                        })}
                                    </span>
                                </button>
                            </li>
                    ))}
                </ol>
            </div>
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