import { useState } from "react";
import type { Course, MyCoursesProps } from "../../types";
import DetailsModal from "../DetailsModal";
import ScrollArea from "../ScrollArea";
import FilterRow from "../FilterRow";

export default function MyCourses({ courses, selection }: MyCoursesProps) {
    const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-bold">My Courses</h1>
            </div>
            <ScrollArea>
                <ol>
                    {courses.map(course => (
                        <FilterRow
                            key={course.id}
                            label={`${course.title} ${course.level}`}
                            pressed={selection.isSelected(course.id)}
                            onToggle={() => selection.toggle(course.id)}
                            onDetails={() => setSelectedCourse(course)}
                        />
                    ))}
                </ol>
            </ScrollArea>
            {selectedCourse && (
                <DetailsModal
                    title={selectedCourse.title}
                    rows={[
                        ["Language", selectedCourse.language],
                        ["Level", selectedCourse.level],
                        ["Material", selectedCourse.material],
                    ]}
                    onClose={() => setSelectedCourse(null)}
                />
            )}
        </div>
    );
}