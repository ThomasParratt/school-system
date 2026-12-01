import { useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { EventContentArg, EventInput, EventClickArg } from "@fullcalendar/core";
import type { Course, Session, MyLessonsProps } from "../../types";
import { getMySession } from "../../services/sessionService";
import { useEscapeKey } from "../../hooks/useEscapeKey";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "startsAt" | "endsAt"> & { title?: string };

export default function MyStudentCalendar({ token, courses, sessions }: MyLessonsProps) {
  const [clickedSession, setClickedSession] = useState<Session | null>(null)
  useEscapeKey(clickedSession !== null, () => setClickedSession(null));

  const events = useMemo<EventInput[]>(
      () =>
          sessions.map((session: CalendarSession) => ({
              id: String(session.id),
              title:
                  courses.find(
                      (course: Course) => course.id === session.courseId
                  )?.title ??
                  session.title ??
                  "",
              start: session.startsAt,
              end: session.endsAt ?? undefined,
              extendedProps: {
                  location: session.location,
                  courseId: session.courseId,
              },
          })),
      [courses, sessions]
  );

  const eventContent = (arg: EventContentArg) => {
    const { title, start, end } = arg.event;
    const { location } = arg.event.extendedProps;

    return (
      <div className="p-1">
        <div>{title}</div>
        <div>{location}</div>
        <div>
          {start?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}{" "}
          -{" "}
          {end?.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}
        </div>
      </div>
    );
  };

  const handleEventClick = async (clickInfo: EventClickArg) => {
    const event = clickInfo.event;
    const session = await getMySession(token, Number(event.id));
    setClickedSession(session.data);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="min-h-0 flex-1">
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView="timeGridWeek"
          buttonText={{ today: "Today" }}
          dayHeaderContent={(arg) => {
            const date = arg.date;
            return `${arg.text.split(' ')[0]} ${date.getDate()}/${date.getMonth() + 1}`;
          }}
          height="100%"
          allDaySlot={false}
          firstDay={1}
          slotMinTime="08:00:00"
          slotMaxTime="22:00:00"
          slotDuration="00:15:00"
          slotLabelFormat={{
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
          }}
          eventTimeFormat={{
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
          }}
          eventBackgroundColor="#5759e9"
          selectable={true}
          selectMirror={true}
          events={events}
          eventClick={handleEventClick}
          eventInteractive={true}
          eventContent={eventContent}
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