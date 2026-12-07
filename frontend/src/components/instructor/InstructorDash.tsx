import { useAuth } from "../../context/useAuth";
import type { MyStudent, Course, Session } from "../../types";
import { useState, useEffect } from "react";
import { getUserCourses, getUserSessions, getUserStudents } from "../../services/userService";
import MyCourses from "./MyCourses";
import MyCalendar from "./MyCalendar";
import MyLessons from "./MyLessons";
import MyStudents from "./MyStudents";
import RoomSchedule from "../rooms/RoomSchedule";
import { ROOM_SCHEDULE_PANEL } from "../rooms/roomSchedulePanel";
import { useInstructorTab } from "./instructorTabs";
import { rowToggle, useCalendarFilter, type FilterKey } from "../../lib/calendarFilter";
import CalendarFilterBar from "../CalendarFilterBar";

export default function InstructorDash() {
  const { token } = useAuth();
  const [users, setUsers] = useState<MyStudent[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);

  const fetchSessions = async () => {
    if (!token) return;
    const data = await getUserSessions(token);
    setSessions(data.data);
  };

  useEffect(() => {
    if (!token) return;

    const loadData = async () => {
      try {
        const [studentsResponse, coursesResponse, sessionsResponse] =
          await Promise.all([
            getUserStudents(token),
            getUserCourses(token),
            getUserSessions(token),
          ]);

        setUsers(studentsResponse.data);
        setCourses(coursesResponse.data);
        setSessions(sessionsResponse.data);
      } catch (error) {
        console.error("Failed to load instructor dashboard data", error);
      }
  };

  void loadData();
}, [token]);

  // The tabs themselves are in the page header (InstructorTabs).
  const [tab] = useInstructorTab();

  // Rows selected in My Students and My Courses narrow the calendar (not My Lessons) to
  // the sessions of the selected courses and of the selected students' courses.
  const filter = useCalendarFilter();
  const find = (key: FilterKey) =>
    key.kind === "course"
      ? courses.find(c => c.id === key.id)
      : users.find(u => u.id === key.id);
  const selected = filter.selected.flatMap(key => {
    const row = find(key);
    if (!row) return [];
    return "courseIds" in row
      ? [{ label: `${row.secondName}, ${row.firstName}`, courseIds: row.courseIds }]
      : [{ label: `${row.title} ${row.level}`, courseIds: [row.id] }];
  });
  const shownCourseIds = new Set(selected.flatMap(row => row.courseIds));
  const calendarSessions = selected.length > 0
    ? sessions.filter(session => shownCourseIds.has(session.courseId))
    : sessions;

  if (tab === "rooms") {
    return (
      <div className="flex flex-1 min-h-0 pt-4 print:block print:pt-0">
        <div className={ROOM_SCHEDULE_PANEL}>
          <RoomSchedule token={token} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 min-h-0 gap-4 pt-4">

      {/* Side column */}
      <div className="flex flex-col flex-1 min-w-0 min-h-0 gap-4">
        <div className="flex-none max-h-[30%] min-h-0 bg-gray-100 rounded-xl p-4 flex flex-col text-left">
          <MyStudents token={token} users={users} courses={courses} selection={rowToggle(filter, "student")} />
        </div>

        <div className="flex-none max-h-[30%] min-h-0 bg-gray-100 rounded-xl p-4 flex flex-col text-left">
          <MyCourses token={token} courses={courses} selection={rowToggle(filter, "course")} />
        </div>

        <div className="flex-1 min-h-0 bg-gray-100 rounded-xl p-4 flex flex-col text-left">
          <MyLessons token={token} courses={courses} sessions={sessions} refreshSessions={fetchSessions} />
        </div>
      </div>

      {/* Main Calendar */}
      <div className="flex-[3] min-h-0 h-full bg-gray-100 rounded-xl p-4 flex flex-col text-left">
        <CalendarFilterBar labels={selected.map(row => row.label)} onClear={filter.clear} />
        <MyCalendar token={token} courses={courses} sessions={calendarSessions} refreshSessions={fetchSessions} />
      </div>
    </div>
  );
}