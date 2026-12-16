import type { Course } from "../types";

type Props = {
    courses: Course[];
    value: number | undefined;
    onChange: (courseId: number | undefined) => void;
};

/** Picks the course whose lessons My Lessons lists, or all courses. */
export default function LessonCourseSelect({ courses, value, onChange }: Props) {
    return (
        <select
            aria-label="Course"
            value={value ?? ""}
            onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)}
            className="min-w-0 max-w-[60%] truncate border border-gray-200 bg-white rounded p-1 text-sm"
        >
            <option value="">All courses</option>
            {courses.map(course => (
                <option key={course.id} value={course.id}>
                    {course.title} {course.level}
                </option>
            ))}
        </select>
    );
}
