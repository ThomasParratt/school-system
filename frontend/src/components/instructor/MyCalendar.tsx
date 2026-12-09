import { useCallback, useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import type { DateSelectArg, DatesSetArg, EventInput, EventClickArg } from "@fullcalendar/core";
import { BASE_CALENDAR_OPTIONS, sessionToEvent, unavailabilityOf, unavailabilityToEvents } from "../../lib/calendar";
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
import { RejectionNotices, TimeOffDetails, TimeOffForm } from "./TimeOff";
import { newDraft, useMyUnavailability, type TimeOffDraft } from "../../hooks/useMyUnavailability";

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt"> & { title?: string };

export default function MyCalendar({ token, courses, sessions, refreshSessions }: CalendarProps) {
  // The instructor's time off, whatever its status, so they see what is still pending.
  const unavailability = useMyUnavailability(token);
  const [draft, setDraft] = useState<TimeOffDraft | null>(null);
  const [clickedBlock, setClickedBlock] = useState<{ id: number; occurrence: string } | null>(null);

  // The dates shown, to lay out the occurrences of time off that repeats.
  const [range, setRange] = useState<{ from: number; to: number } | null>(null);
  const handleDatesSet = useCallback((arg: DatesSetArg) => {
      const next = { from: arg.start.getTime(), to: arg.end.getTime() };
      setRange(prev => (prev?.from === next.from && prev.to === next.to ? prev : next));
  }, []);

  const events = useMemo<EventInput[]>(
      () => [
          ...(range
              ? unavailability.rows.flatMap(u => unavailabilityToEvents(u, new Date(range.from), new Date(range.to)))
              : []),
          ...sessions.map((session: CalendarSession) =>
              sessionToEvent(
                  session,
                  courses.find((course: Course) => course.id === session.courseId),
                  session.title
              )
          ),
      ],
      [courses, sessions, unavailability.rows, range]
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

  /** Selecting a time range opens the time-off form for it. */
  const handleSelect = (info: DateSelectArg) => {
      info.view.calendar.unselect();
      setDraft(newDraft(info.start, info.end));
  };

  const handleEventClick = async (clickInfo: EventClickArg) => {
      if (!token) return;

      const event = clickInfo.event;
      const block = unavailabilityOf(event);
      if (block) {
          setClickedBlock(block);
          return;
      }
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
      <RejectionNotices token={token} rows={unavailability.rows} onChanged={unavailability.reload} />
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-sm text-gray-600">
          Select a time, or use the button, to ask for time off. An admin approves it; click it to unblock it.
        </p>
        <button
          type="button"
          onClick={() => {
            const start = new Date();
            start.setHours(start.getHours() + 1, 0, 0, 0);
            setDraft(newDraft(start, new Date(start.getTime() + 60 * 60 * 1000)));
          }}
          className="shrink-0 bg-indigo-600 text-white px-3 py-1 rounded hover:bg-indigo-400"
        >
          Mark unavailable
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <FullCalendar
          {...BASE_CALENDAR_OPTIONS}
          selectable={true}
          selectMirror={true}
          events={events}
          select={handleSelect}
          // Time in the past can't be blocked.
          selectAllow={(span) => span.start >= new Date()}
          datesSet={handleDatesSet}
          eventClick={handleEventClick}
        />
        <TimeOffForm token={token} draft={draft} onChange={setDraft} onClose={() => setDraft(null)} onSaved={unavailability.reload} />
        <TimeOffDetails
            token={token}
            block={unavailability.rows.find(u => u.id === clickedBlock?.id) ?? null}
            occurrence={clickedBlock?.occurrence ?? null}
            onClose={() => setClickedBlock(null)}
            onChanged={unavailability.reload}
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