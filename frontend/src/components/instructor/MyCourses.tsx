import { useState } from "react";
import type { Course, MyCoursesProps } from "../../types";
import { useEscapeKey } from "../../hooks/useEscapeKey";
import ScrollArea from "../ScrollArea";

export default function MyCourses({ courses }: MyCoursesProps) {
    const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
    useEscapeKey(selectedCourse !== null, () => setSelectedCourse(null));

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-bold">My Courses</h1>
            </div>
            <ScrollArea>
                <ol>
                    {courses.map(course => (
                        <li key={course.id} className="mb-1">
                            <button
                                type="button"
                                onClick={() => setSelectedCourse(course)}
                                className="w-full text-left px-2 py-1 rounded cursor-pointer hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-indigo-600"
                            >
                                <span className="block truncate" title={`${course.title} ${course.level}`}>
                                    {course.title} {course.level}
                                </span>
                            </button>
                        </li>
                    ))}
                </ol>
            </ScrollArea>
            {selectedCourse && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setSelectedCourse(null)}>
                    <div className="bg-white p-6 rounded shadow-lg w-[420px] relative" onClick={(e) => e.stopPropagation()}>
                    
                        <button
                            type="button"
                            aria-label="Close"
                            onClick={() => setSelectedCourse(null)}
                            className="absolute top-2 right-3 text-gray-500 hover:text-black"
                        >
                            ✕
                        </button>

                        <h2 className="text-lg font-bold mb-4">
                            {selectedCourse.title}
                        </h2>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Language</strong>
                            <div>{selectedCourse.language}</div>
                        </div>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Level</strong>
                            <div>{selectedCourse.level}</div>
                        </div>
                        <div className="flex justify-between items-center mb-2">
                            <strong>Material</strong>
                            <div>{selectedCourse.material}</div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}