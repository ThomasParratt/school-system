import Instructors from "./Instructors";
import Students from "./Students";
import Courses from "./Courses";
import Calendar from "./Calendar";
import Locations from "./Locations";
import Rooms from "./Rooms";
import UnavailabilityRequests from "./UnavailabilityRequests";
import RoomSchedule from "../rooms/RoomSchedule";
import { ROOM_SCHEDULE_PANEL } from "../rooms/roomSchedulePanel";
import { useAuth } from "../../context/useAuth";
import { getAllUsers } from "../../services/userService";
import { getAllCourses } from "../../services/courseService";
import type { User, Course } from "../../types";
import { useState, useEffect } from "react";
import { useAdminTab } from "./adminTabs";
import { filterGroups, idsOf, rowToggle, useCalendarFilter, type FilterKey } from "../../lib/calendarFilter";
import CalendarFilterBar from "../CalendarFilterBar";

export default function AdminDash() {
  const { token } = useAuth();
  // Every user, for the course form's instructor and student pickers. The Instructors
  // and Students lists page their own.
  const [users, setUsers] = useState<User[]>([]);
  // Every course, for the Students course picker and the Calendar. The Courses list
  // pages its own.
  const [courses, setCourses] = useState<Course[]>([]);

  // The tabs themselves are in the page header (AdminTabs).
  const [tab] = useAdminTab();

  // Rows selected in the Overview boxes narrow the calendar. A row deleted since it was
  // selected drops out here, as its user or course is no longer in the lists.
  const filter = useCalendarFilter();
  const labelOf = (key: FilterKey): string | undefined => {
    if (key.kind === "course") {
      const course = courses.find(c => c.id === key.id);
      return course && `${course.title} ${course.level}`;
    }
    const user = users.find(u => u.id === key.id);
    return user && `${user.secondName}, ${user.firstName}`;
  };
  const selected = filter.selected.filter(key => labelOf(key) !== undefined);
  const sessionFilter = {
    courseIds: idsOf(selected, "course"),
    instructorIds: idsOf(selected, "instructor"),
    studentIds: idsOf(selected, "student"),
  };
  // "Add session" needs one course: the one selected, when nothing else is.
  const addCourseId = selected.length === 1 && selected[0]!.kind === "course" ? selected[0]!.id : null;

  const fetchUsers = async () => {
    if (!token) return;
    setUsers(await getAllUsers(token));
  };

  const fetchCourses = async () => {
    if (!token) return;
    setCourses(await getAllCourses(token));
  };

  useEffect(() => {
    if (!token) return;

    const loadData = async () => {
      try {
        const [usersResponse, coursesResponse] = await Promise.all([
          getAllUsers(token),
          getAllCourses(token),
        ]);

        setUsers(usersResponse);
        setCourses(coursesResponse);
      } catch (error) {
        console.error("Failed to load admin dashboard data", error);
      }
  };

  void loadData();
}, [token]);

  const box = "flex-1 min-h-0 bg-gray-100 rounded-xl p-4 flex flex-col text-left";
  // A tab shows one list on its own, centred so the row actions stay near the names.
  const fullPanel = "flex-1 min-h-0 w-full max-w-4xl mx-auto bg-gray-100 rounded-xl p-6 flex flex-col text-left";

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-4 pt-4 print:block print:pt-0">
      {tab === "overview" && (
        <div className="flex flex-1 min-h-0 gap-4">
          {/* Side column */}
          <div className="flex flex-col flex-1 gap-4">
            <div className={box}>
              <Instructors token={token} courses={courses} refreshUsers={fetchUsers} variant="compact" selection={rowToggle(filter, "instructor")} />
            </div>

            <div className={box}>
              <Students token={token} courses={courses} refreshUsers={fetchUsers} variant="compact" selection={rowToggle(filter, "student")} />
            </div>

            <div className={box}>
              <Courses token={token} users={users} refreshCourses={fetchCourses} variant="compact" selection={rowToggle(filter, "course")} />
            </div>
          </div>

          {/* Main Calendar */}
          <div className="flex-[3] min-h-0 h-full bg-gray-100 rounded-xl p-4 flex flex-col">
            <Calendar
              token={token}
              courses={courses}
              users={users}
              filter={sessionFilter}
              addCourseId={addCourseId}
              onChooseCourse={(courseId) =>
                filter.setSelected(courseId === null ? [] : [{ kind: "course", id: courseId }])
              }
              filterBar={(empty) => (
                <CalendarFilterBar groups={filterGroups(selected, labelOf)} empty={empty} emptyInView onClear={filter.clear} />
              )}
            />
          </div>
        </div>
      )}

      {tab === "instructors" && (
        <div className={fullPanel}>
          <Instructors token={token} courses={courses} refreshUsers={fetchUsers} />
        </div>
      )}

      {tab === "students" && (
        <div className={fullPanel}>
          <Students token={token} courses={courses} refreshUsers={fetchUsers} />
        </div>
      )}

      {tab === "locations" && (
        // Both lists at full height, with the panel scrolling as a whole.
        <div className={`${fullPanel} gap-8 overflow-y-auto`}>
          <div className="shrink-0"><Locations token={token} /></div>
          <div className="shrink-0"><Rooms token={token} /></div>
        </div>
      )}

      {tab === "unavailability" && (
        <div className={fullPanel}>
          <UnavailabilityRequests token={token} />
        </div>
      )}

      {tab === "rooms" && (
        <div className={ROOM_SCHEDULE_PANEL}>
          <RoomSchedule token={token} />
        </div>
      )}

      {tab === "courses" && (
        <div className={fullPanel}>
          <Courses token={token} users={users} refreshCourses={fetchCourses} />
        </div>
      )}
    </div>
  );
}
