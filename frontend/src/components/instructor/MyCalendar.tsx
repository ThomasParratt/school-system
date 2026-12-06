import { useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import type { EventInput, EventClickArg } from "@fullcalendar/core";
import { BASE_CALENDAR_OPTIONS, sessionToEvent } from "../../lib/calendar";
import type { Course, Session, CalendarProps } from "../../types";
import { getMySession, updateSession } from "../../services/sessionService";
import CrudModal from "../admin/CrudModal";
import { locationError, toSessionUpdate } from "../../lib/validation";
import { showError } from "../../lib/errors";
import { saveWithScheduleCheck } from "../../lib/scheduleSave";
import { useLocations } from "../../hooks/useLocations";
import SessionPlaceFields from "../SessionPlaceFields";
import { useRooms } from "../../hooks/useRooms";
import { useAttendance } from "../../hooks/useAttendance";
import AttendanceFields from "../AttendanceFields";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt"> & { title?: string };

export default function MyCalendar({ token, courses, sessions, refreshSessions }: CalendarProps) {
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
  const [clickedSession, setClickedSession] = useState<Session | null>(null)
  const [editForm, setEditForm] = useState<Partial<Session>>({});
  const { locations } = useLocations(token);
  const rooms = useRooms(token);
  const attendance = useAttendance(token, clickedSession?.id, true);

  async function handleUpdateSession(sessionId: number) {
      if (!token || !editForm) return;
      const problem = locationError(editForm.locationId);
      if (problem) {
          alert(problem);
          return;
      }

      // Instructors can't override a schedule conflict; the API's message says why.
      const saved = await saveWithScheduleCheck(
          () => updateSession(token, sessionId, toSessionUpdate(editForm)),
          { canOverride: false }
      );
      if (!saved) return;
      // After the session, so a schedule conflict stops the whole save.
      if (!(await attendance.save())) return;
      await refreshSessions();
      setClickedSession(null);
  }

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
          locationId: session.data.locationId,
          roomId: session.data.roomId,
          online: session.data.online,
          content: session.data.content ?? "",
          homework: session.data.homework ?? ""
      });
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
        </CrudModal>
      </div>
    </div>
  );
}