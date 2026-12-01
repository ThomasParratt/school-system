import { useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { EventContentArg, EventInput, EventClickArg } from "@fullcalendar/core";
import type { Course, Session, CalendarProps } from "../../types";
import { getMySession, updateSession } from "../../services/sessionService";
import CrudModal from "../admin/CrudModal";
import { locationError, toSessionUpdate } from "../../lib/validation";
import { showError } from "../../lib/errors";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "startsAt" | "endsAt"> & { title?: string };

export default function MyCalendar({ token, courses, sessions, refreshSessions }: CalendarProps) {
  const events = useMemo<EventInput[]>(
      () =>
          sessions.map((session: CalendarSession) => ({
              id: String(session.id),
              title:
                  courses.find((course: Course) => course.id === session.courseId)
                      ?.title ?? session.title ?? "",
              start: session.startsAt,
              end: session.endsAt ?? undefined,
              extendedProps: {
                  location: session.location,
                  courseId: session.courseId,
              },
          })),
      [courses, sessions]
  );
  const [clickedSession, setClickedSession] = useState<Session | null>(null)
  const [editForm, setEditForm] = useState<Partial<Session>>({});

  async function handleUpdateSession(sessionId: number) {
      if (!token || !editForm) return;
      const problem = locationError(editForm.location);
      if (problem) {
          alert(problem);
          return;
      }

      try {
          await updateSession(token, sessionId, toSessionUpdate(editForm));
          await refreshSessions();
          setClickedSession(null);
      } catch (err) {
          showError(err);
      }
  }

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
      if (!token) return;

      const event = clickInfo.event;
      let session;
      try {
          session = await getMySession(token, Number(event.id));
      } catch (err) {
          showError(err);
          return;
      }

      setClickedSession(session.data);
      setEditForm({
          location: session.data.location,
          content: session.data.content ?? "",
          homework: session.data.homework ?? ""
      });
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
        <CrudModal
            open={!!clickedSession}
            onClose={() => setClickedSession(null)}
            onSave={() =>
                handleUpdateSession(clickedSession!.id)
            }
        >
            <h2 className="text-lg font-bold mb-4">
                {courses.find(
                    (course: Course) => course.id === clickedSession?.courseId
                )?.title ?? ""}
            </h2>
            <p className="flex justify-between items-center mb-2">
                <strong>Location</strong>
                <input
                    value={editForm.location || ""}
                    onChange={(e) =>
                        setEditForm(prev => ({
                            ...prev!,
                            location: e.target.value
                        }))
                    }
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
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
        </CrudModal>
      </div>
    </div>
  );
}