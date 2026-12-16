import { useState, useEffect, useCallback, useRef } from "react";
import FullCalendar from "@fullcalendar/react";
import type {
  DateSelectArg,
  DatesSetArg,
  EventClickArg,
  EventDropArg,
  EventInput
} from "@fullcalendar/core";
import type { EventResizeDoneArg } from "@fullcalendar/interaction";
import { addCourseSession } from "../../services/courseService";
import { getAllSessions, deleteSession, getSession, adminUpdateSession } from "../../services/sessionService";
import { BASE_CALENDAR_OPTIONS, languageColour, sessionToEvent, toLocalInput, unavailabilityOf, unavailabilityToEvents } from "../../lib/calendar";
import { getUnavailability } from "../../services/unavailabilityService";
import type { Course, Session, User } from "../../types";
import CrudModal from "./CrudModal";
import { locationError, sessionTimesError, toSessionUpdate } from "../../lib/validation";
import { errorMessage, showError } from "../../lib/errors";
import { saveWithScheduleCheck } from "../../lib/scheduleSave";
import { useLocations } from "../../hooks/useLocations";
import SessionPlaceFields from "../SessionPlaceFields";
import { useRooms } from "../../hooks/useRooms";
import { useAttendance } from "../../hooks/useAttendance";
import AttendanceFields from "../AttendanceFields";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt"> & { title?: string };

/**
 * Which sessions the calendar shows: those matching every non-empty list (and any ID
 * within it), or all of them when every list is empty.
 */
export type SessionFilter = {
  courseIds: number[];
  instructorIds: number[];
  studentIds: number[];
};

type CalendarProps = {
  token: string | null;
  courses: Course[];
  /** Every user, to say who teaches the course in the session popups. */
  users: User[];
  filter: SessionFilter;
  /** The course "Add session" adds to: set when the filter is that one course alone. */
  addCourseId: number | null;
  /** The course dropdown: a course narrows the filter to it alone, null clears it. */
  onChooseCourse: (courseId: number | null) => void;
  /**
   * Shown under the heading, e.g. what the filter shows and a way to clear it. Told
   * whether the filter leaves no sessions in the dates shown.
   */
  filterBar?: (empty: boolean) => React.ReactNode;
};

const NO_COURSE_MESSAGE =
  "Cannot add session. Choose a course from the drop down menu, or select only that course in the Courses box.";

/** A session is one 45-minute lesson, or two back to back. */
const LESSON_MINUTES = 45;
const LENGTHS = [
  { minutes: LESSON_MINUTES, label: "45 min (one lesson)" },
  { minutes: 2 * LESSON_MINUTES, label: "90 min (double lesson)" },
];

type AddForm = {
  locationId?: number;
  roomId?: number | null;
  online?: boolean;
  /** A datetime-local value, in the browser's time zone. */
  startsAt: string;
  minutes: number;
};

const EMPTY_ADD_FORM: AddForm = { startsAt: "", minutes: LESSON_MINUTES };

/** The body flag that saves despite a schedule conflict, once the admin has agreed. */
const override = (ignoreConflicts: boolean) => (ignoreConflicts ? { ignoreConflicts: true } : {});

export default function Calendar({ token, courses, users, filter, addCourseId, onChooseCourse, filterBar }: CalendarProps) {
  const [events, setEvents] = useState<EventInput[]>([]);
  // A key rather than the object, so a filter rebuilt with the same IDs doesn't refetch.
  const filterKey = JSON.stringify(filter);
  const filtered = filter.courseIds.length + filter.instructorIds.length + filter.studentIds.length > 0;
  const [clickedSession, setClickedSession] = useState<Session | null>(null);
  const [clickedEventId, setClickedEventId] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<Partial<Session>>({});
  const [add, setAdd] = useState(false);
  const [addForm, setAddForm] = useState<AddForm>(EMPTY_ADD_FORM);
  const { locations } = useLocations(token);
  const rooms = useRooms(token);
  const attendance = useAttendance(token, clickedSession?.id, false);

  const calendarRef = useRef<FullCalendar | null>(null);

  // The dates the calendar shows (to is exclusive). Only these sessions are fetched.
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);

  const handleDatesSet = useCallback((arg: DatesSetArg) => {
      const from = arg.start.toISOString();
      const to = arg.end.toISOString();
      setRange(prev => (prev?.from === from && prev.to === to ? prev : { from, to }));
  }, []);

  async function handleUpdateSession(sessionId: number) {
      if (!token || !editForm) return;
      const problem = locationError(editForm.locationId);
      if (problem) {
          alert(problem);
          return;
      }

      const saved = await saveWithScheduleCheck(
          ignore => adminUpdateSession(token, sessionId, { ...toSessionUpdate(editForm), ...override(ignore) }),
          { canOverride: true }
      );
      if (!saved) return;
      // After the session, so a schedule conflict stops the whole save.
      if (!(await attendance.save())) return;
      setClickedSession(null);
      setEvents(await loadSessions());
  }

  async function handleAddSession() {
      if (!token || !addForm) return;
      if (addCourseId === null) {
        alert(NO_COURSE_MESSAGE);
        return;
      }

      const startsAt = new Date(addForm.startsAt);
      const endsAt = new Date(startsAt.getTime() + addForm.minutes * 60 * 1000);
      const problem = locationError(addForm.locationId) ?? sessionTimesError(startsAt, endsAt);
      if (problem) {
        alert(problem);
        return;
      }

      const saved = await saveWithScheduleCheck(
          ignore => addCourseSession(token, addCourseId, {
            locationId: addForm.locationId!,
            roomId: addForm.roomId ?? null,
            online: addForm.online ?? false,
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
            ...override(ignore),
          }),
          { canOverride: true }
      );
      if (!saved) return;
      setAdd(false);
      setEvents(await loadSessions());
  }

  const handleOpenAddModal = () => {
      if (addCourseId === null) {
          alert(NO_COURSE_MESSAGE);
          return;
      }

      setAddForm(EMPTY_ADD_FORM);
      setAdd(true);
  };

  const getCourse = useCallback(
      (courseId?: number) =>
          courseId === undefined
              ? undefined
              : courses.find((course: Course) => course.id === courseId),
      [courses]
  );
  const getCourseTitle = (courseId?: number) => getCourse(courseId)?.title ?? "";

  /** A session popup's heading: the course, and who teaches it. */
  const courseHeading = (courseId?: number) => {
      const instructorId = getCourse(courseId)?.instructorId;
      const instructor = users.find(user => user.id === instructorId);
      return (
          <div className="mb-4 pr-6">
              <h2 className="text-lg font-bold">{getCourseTitle(courseId)}</h2>
              {instructor && (
                  <p className="text-sm text-gray-600">
                      Taught by {instructor.firstName} {instructor.secondName}
                  </p>
              )}
          </div>
      );
  };

  /**
   * Load from backend (source of truth)
   */
  const loadSessions = useCallback(async (): Promise<EventInput[]> => {
      if (!token || !range) return [];

      const { courseIds, instructorIds, studentIds } = JSON.parse(filterKey) as SessionFilter;

      try {
          // An empty list is left out of the query, so no filter fetches every session.
          // The time off of the instructors selected, pending or approved, shows too.
          const [data, unavailability] = await Promise.all([
              getAllSessions(token, {
                  from: range.from,
                  to: range.to,
                  courseId: courseIds,
                  instructorId: instructorIds,
                  studentId: studentIds,
              }),
              instructorIds.length > 0
                  ? getUnavailability(token, { instructorId: instructorIds, endsAfter: range.from, startsBefore: range.to })
                  : Promise.resolve({ data: [] }),
          ]);

          return [
              ...unavailability.data
                  .filter(u => u.status !== "rejected")
                  .flatMap(u => unavailabilityToEvents(u, new Date(range.from), new Date(range.to), { withName: true })),
              ...data.map((session: CalendarSession) =>
                  sessionToEvent(session, getCourse(session.courseId), session.title)
              ),
          ];
      } catch (error) {
          console.error("Failed to load sessions:", error);
          return [];
      }
  }, [token, range, filterKey, getCourse]);


  useEffect(() => {
      let cancelled = false;
      const refreshEvents = async () => {
          const nextEvents = await loadSessions();

          if (!cancelled) {
              setEvents(nextEvents);
          }
      };
      void refreshEvents();
      return () => {
          cancelled = true;
      };
  }, [loadSessions]);

  /**
   * CREATE FLOW
   * Selecting a time range opens the add form at that time. A selection of 90 minutes
   * or more is a double lesson.
   */
  const handleSelect = (info: DateSelectArg) => {
    info.view.calendar.unselect();

    if (addCourseId === null) {
      alert(NO_COURSE_MESSAGE);
      return;
    }

    const selectedMinutes = (info.end.getTime() - info.start.getTime()) / (60 * 1000);
    setAddForm({
      startsAt: toLocalInput(info.start),
      minutes: selectedMinutes >= 2 * LESSON_MINUTES ? 2 * LESSON_MINUTES : LESSON_MINUTES,
    });
    setAdd(true);
  };

  /**
   * DELETE FLOW
   */
  const handleEventClick = async (clickInfo: EventClickArg) => {
      if (!token) return;

      const event = clickInfo.event;
      // Time off is decided on the Unavailability tab.
      if (unavailabilityOf(event) !== null) return;
      let session;
      try {
          session = await getSession(token, Number(event.id));
      } catch (err) {
          showError(err);
          return;
      }

      setClickedSession(session.data);
      setClickedEventId(Number(event.id));
      setEditForm({
          locationId: session.data.locationId,
          roomId: session.data.roomId,
          online: session.data.online,
          content: session.data.content ?? "",
          homework: session.data.homework ?? ""
      });
  };

  async function handleEventDelete() {
    if (!token || !clickedEventId) return;
    if (!confirm("Delete this session?")) return;

    try {
      await deleteSession(token, clickedEventId);

      const calendarApi = calendarRef.current?.getApi();
      const event = calendarApi?.getEventById(String(clickedEventId));

      event?.remove();

      setClickedSession(null);
      setClickedEventId(null);
    } catch (err) {
      console.error(err);
      alert(`Delete failed: ${errorMessage(err)} Reloading the calendar.`);
      setEvents(await loadSessions());
    }
  }

  const handleEventDrop = async (info: EventDropArg) => {
    if (!token) return;

    const event = info.event;
    const problem = event.start ? sessionTimesError(event.start, event.end) : "Please choose a valid start time.";
    if (problem) {
      alert(problem);
      info.revert();
      return;
    }

    // Undo the move if it wasn't saved: an error, or a conflict the admin didn't override.
    const saved = await saveWithScheduleCheck(
      ignore => adminUpdateSession(token, Number(event.id), {
        startsAt: event.start!.toISOString(),
        endsAt: event.end?.toISOString(),
        ...override(ignore),
      }),
      { canOverride: true }
    );
    if (!saved) info.revert();
  }

  const handleEventResize = async (info: EventResizeDoneArg) => {
    if (!token) return;

    const event = info.event;
    const problem = event.start ? sessionTimesError(event.start, event.end) : "Please choose a valid start time.";
    if (problem) {
      alert(problem);
      info.revert();
      return;
    }

    // Undo the move if it wasn't saved: an error, or a conflict the admin didn't override.
    const saved = await saveWithScheduleCheck(
      ignore => adminUpdateSession(token, Number(event.id), {
        startsAt: event.start!.toISOString(),
        endsAt: event.end?.toISOString(),
        ...override(ignore),
      }),
      { canOverride: true }
    );
    if (!saved) info.revert();
  }

  return (
    <div className="min-h-0 flex-1 flex flex-col">
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-xl font-bold">Sessions</h1>

        <div className="flex items-center gap-2">
          {addCourseId !== null && (
            <span
              aria-hidden="true"
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: languageColour(getCourse(addCourseId)?.language) }}
            />
          )}
          {/* In step with the boxes' selection: it shows a course when that course is all
              that's selected, and choosing one replaces the selection. */}
          <select
            aria-label="Course"
            value={addCourseId !== null ? String(addCourseId) : filtered ? "selection" : ""}
            onChange={(e) => onChooseCourse(e.target.value ? Number(e.target.value) : null)}
            className="w-64 rounded border border-gray-200 p-1"
          >
            {filtered && addCourseId === null && (
              <option value="selection" disabled>Selected in the boxes</option>
            )}
            <option value="">All courses</option>
            {courses.map((course: Course) => (
              <option key={course.id} value={course.id}>
                {course.title}
              </option>
            ))}
          </select>
          <button
            onClick={handleOpenAddModal}
            className="bg-indigo-600 text-white px-3 py-1 rounded hover:bg-indigo-400"
          >
            Add session
          </button>
        </div>
      </div>
      {filterBar?.(filtered && events.every(event => unavailabilityOf(event) !== null))}
      <div className="min-h-0 flex-1">
        <FullCalendar
          ref={calendarRef}
          {...BASE_CALENDAR_OPTIONS}
          editable={true}
          selectable={true}
          selectMirror={true}
          events={events}
          datesSet={handleDatesSet}
          select={handleSelect}
          eventClick={handleEventClick}
          eventDrop={handleEventDrop}
          eventResize={handleEventResize}
        />
        {addCourseId !== null && (<CrudModal
            open={!!add}
            onClose={() => setAdd(false)}
            onSave={() =>
                handleAddSession()
            }
        >
            {courseHeading(addCourseId)}
            <SessionPlaceFields
                locations={locations}
                rooms={rooms}
                locationId={addForm.locationId}
                roomId={addForm.roomId}
                online={addForm.online}
                onChange={(place) => setAddForm(prev => ({ ...prev, ...place }))}
            />
            <p className="flex justify-between items-center mb-2">
                <strong>Starts at</strong>

                <input
                    type="datetime-local"
                    value={addForm.startsAt}
                    onChange={(e) =>
                        setAddForm(prev => ({
                            ...prev,
                            startsAt: e.target.value
                        }))
                    }
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>Length</strong>
                <select
                    value={addForm.minutes}
                    onChange={(e) => setAddForm(prev => ({ ...prev, minutes: Number(e.target.value) }))}
                    className="border border-gray-200 rounded p-1 w-64"
                >
                    {LENGTHS.map(length => (
                        <option key={length.minutes} value={length.minutes}>{length.label}</option>
                    ))}
                </select>
            </p>
        </CrudModal>)}
        <CrudModal
            open={!!clickedSession}
            onClose={() => setClickedSession(null)}
            onSave={() =>
                handleUpdateSession(clickedSession!.id)
            }
        >
            {courseHeading(clickedSession?.courseId)}
            <SessionPlaceFields
                locations={locations}
                rooms={rooms}
                locationId={editForm.locationId}
                roomId={editForm.roomId}
                online={editForm.online}
                onChange={(place) => setEditForm(prev => ({ ...prev, ...place }))}
            />
            <p className="flex justify-between items-center mb-2">
                <strong>Content</strong>
                <textarea
                    value={editForm.content || ""}
                    onChange={(e) =>
                        setEditForm(prev => ({ ...prev, content: e.target.value }))
                    }
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
            <p className="flex justify-between items-center mb-3">
                <strong>Homework</strong>
                <textarea
                    value={editForm.homework || ""}
                    onChange={(e) =>
                        setEditForm(prev => ({ ...prev, homework: e.target.value }))
                    }
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
            <AttendanceFields {...attendance} />
            <div>
              <button
                  type="button"
                  onClick={handleEventDelete}
                  className="bg-red-600 text-white px-3 py-1 rounded hover:bg-red-400"
              >
                  Delete session
              </button>
            </div>
        </CrudModal>
      </div>
    </div>
  );
}