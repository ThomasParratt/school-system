import { useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import type { EventInput, EventClickArg } from "@fullcalendar/core";
import { BASE_CALENDAR_OPTIONS, sessionToEvent } from "../../lib/calendar";
import type { Course, Session, MyLessonsProps } from "../../types";
import { getMySession } from "../../services/sessionService";
import { useEscapeKey } from "../../hooks/useEscapeKey";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt"> & { title?: string };

export default function MyStudentCalendar({ token, courses, sessions }: MyLessonsProps) {
  const [clickedSession, setClickedSession] = useState<Session | null>(null)
  useEscapeKey(clickedSession !== null, () => setClickedSession(null));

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
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30" onClick={() => setClickedSession(null)}>
              <div className="bg-white p-6 rounded shadow-lg w-[420px] relative" onClick={(e) => e.stopPropagation()}>
              
                  <button
                      type="button"
                      aria-label="Close"
                      onClick={() => setClickedSession(null)}
                      className="absolute top-2 right-3 text-gray-500 hover:text-black"
                  >
                      ✕
                  </button>

                  <h2 className="text-lg font-bold mb-4">
                      {
                          courses.find(
                              (course: Course) => course.id === clickedSession.courseId
                          )?.title ?? ""
                      }
                  </h2>
                  <div className="flex justify-between items-center mb-2">
                      <strong>Location</strong>
                      <div>{clickedSession.location}</div>
                  </div>
                  {clickedSession.online && (
                      <div className="flex justify-between items-center mb-2">
                          <strong>Online</strong>
                          <div>Yes, join online</div>
                      </div>
                  )}
                  {clickedSession.room && (
                      <div className="flex justify-between items-center mb-2">
                          <strong>Room</strong>
                          <div>{clickedSession.room}</div>
                      </div>
                  )}
                  <div className="flex justify-between items-center mb-2">
                      <strong>Content</strong>
                      <div>{clickedSession.content}</div>
                  </div>
                  <div className="flex justify-between items-center mb-2">
                      <strong>Homework</strong>
                      <div>{clickedSession.homework}</div>
                  </div>
              </div>
          </div>
      )}
      </div>
    </div>
  );
}