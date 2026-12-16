import { useAuth } from "../../context/useAuth";
import type { CourseWithInstructor, Session } from "../../types";
import { useState, useEffect } from "react";
import { getUserCourses, getUserSessions } from "../../services/userService";
import MyCourses from "./MyCourses";
import MyCalendar from "./MyCalendar";
import MyLessons from "./MyLessons";
import { filterGroups, rowToggle, useCalendarFilter } from "../../lib/calendarFilter";
import CalendarFilterBar from "../CalendarFilterBar";

export default function StudentDash() {
  const { token } = useAuth();
  const [courses, setCourses] = useState<CourseWithInstructor[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);

  useEffect(() => {
    if (!token) return;

    const loadData = async () => {
      try {
        const [coursesResponse, sessionsResponse] = await Promise.all([
          getUserCourses(token),
          getUserSessions(token),
        ]);

        setCourses(coursesResponse.data);
        setSessions(sessionsResponse.data);
      } catch (error) {
        console.error("Failed to load student dashboard data", error);
      }
    };

    void loadData();
  }, [token]);

  // Courses selected in My Courses narrow the calendar (not My Lessons) to their sessions.
  const filter = useCalendarFilter();
  const selectedCourses = filter.selected.flatMap(key => courses.filter(c => c.id === key.id));
  const shownCourseIds = new Set(selectedCourses.map(c => c.id));
  const calendarSessions = selectedCourses.length > 0
    ? sessions.filter(session => shownCourseIds.has(session.courseId))
    : sessions;

  return (
    <div className="flex flex-1 min-h-0 gap-4 pt-4">

      {/* Side column */}
      <div className="flex flex-col flex-1 min-w-0 min-h-0 gap-4">
        <div className="flex-none max-h-[40%] min-h-0 bg-gray-100 rounded-xl p-4 flex flex-col text-left">
          <MyCourses token={token} courses={courses} selection={rowToggle(filter, "course")} />
        </div>

        <div className="flex-1 min-h-0 bg-gray-100 rounded-xl p-4 flex flex-col text-left">
          <MyLessons token={token} courses={courses} sessions={sessions} />
        </div>
      </div>

      {/* Main Calendar */}
      <div className="flex-[3] min-h-0 h-full bg-gray-100 rounded-xl p-4 flex flex-col text-left">
        <CalendarFilterBar
          groups={filterGroups(selectedCourses.map(c => ({ kind: "course", id: c.id })), key => {
            const course = courses.find(c => c.id === key.id);
            return course && `${course.title} ${course.level}`;
          })}
          empty={calendarSessions.length === 0}
          onClear={filter.clear}
        />
        <MyCalendar token={token} courses={courses} sessions={calendarSessions} />
      </div>
    </div>
  );
}