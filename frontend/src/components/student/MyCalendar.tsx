import { useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import type { EventInput, EventClickArg } from "@fullcalendar/core";
import { BASE_CALENDAR_OPTIONS, sessionToEvent } from "../../lib/calendar";
import type { Course, Session, MyLessonsProps } from "../../types";
import { getMySession } from "../../services/sessionService";
import DetailsModal from "../DetailsModal";
import { lessonDetailRows } from "../../lib/lessons";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt"> & { title?: string };

export default function MyStudentCalendar({ token, courses, sessions }: MyLessonsProps) {
  const [clickedSession, setClickedSession] = useState<Session | null>(null)

  const events = useMemo<EventInput[]>(
      () =>
          sessions.map((session: CalendarSession) =>
              sessionToEvent(
                  session,
                  courses.find((course: Course) => course.id === session.courseId),
                  session.title
              )
          ),
      [courses, sessions]
  );

  const handleEventClick = async (clickInfo: EventClickArg) => {
    const event = clickInfo.event;
    const session = await getMySession(token, Number(event.id));
    setClickedSession(session.data);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="min-h-0 flex-1">
        <FullCalendar
          {...BASE_CALENDAR_OPTIONS}
          selectable={true}
          selectMirror={true}
          events={events}
          eventClick={handleEventClick}
        />
        {clickedSession && (
          <DetailsModal
            title={courses.find((course: Course) => course.id === clickedSession.courseId)?.title}
            rows={lessonDetailRows(
              clickedSession,
              courses.find(course => course.id === clickedSession.courseId)?.instructor
            )}
            onClose={() => setClickedSession(null)}
          />
        )}
      </div>
    </div>
  );
}