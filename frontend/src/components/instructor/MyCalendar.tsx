import { useCallback, useEffect, useMemo, useState } from "react";
import FullCalendar from "@fullcalendar/react";
import type { DateSelectArg, EventInput, EventClickArg } from "@fullcalendar/core";
import { BASE_CALENDAR_OPTIONS, sessionToEvent, toLocalInput, unavailabilityIdOf, unavailabilityToEvent } from "../../lib/calendar";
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
import type { Unavailability } from "../../types";
import { getMyUnavailability, requestUnavailability, withdrawUnavailability } from "../../services/unavailabilityService";
import { isBlank } from "../../lib/validation";

/** The time-off form; the times are datetime-local values, in the browser's time zone. */
type UnavailableForm = { startsAt: string; endsAt: string; reason: string };

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt"> & { title?: string };

export default function MyCalendar({ token, courses, sessions, refreshSessions }: CalendarProps) {
  // The instructor's time off, whatever its status, so they see what is still pending.
  const [unavailability, setUnavailability] = useState<Unavailability[]>([]);
  const [unavailableForm, setUnavailableForm] = useState<UnavailableForm | null>(null);

  const fetchUnavailability = useCallback(async (): Promise<Unavailability[]> => {
      if (!token) return [];
      try {
          return (await getMyUnavailability(token)).data;
      } catch (err) {
          console.error("Failed to load unavailability", err);
          return [];
      }
  }, [token]);
  const loadUnavailability = async () => setUnavailability(await fetchUnavailability());

  useEffect(() => {
      let cancelled = false;
      void fetchUnavailability().then(rows => {
          if (!cancelled) setUnavailability(rows);
      });
      return () => {
          cancelled = true;
      };
  }, [fetchUnavailability]);

  const events = useMemo<EventInput[]>(
      () => [
          ...unavailability.map(u => unavailabilityToEvent(u)),
          ...sessions.map((session: CalendarSession) =>
              sessionToEvent(
                  session,
                  courses.find((course: Course) => course.id === session.courseId),
                  session.title
              )
          ),
      ],
      [courses, sessions, unavailability]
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
      setUnavailableForm({ startsAt: toLocalInput(info.start), endsAt: toLocalInput(info.end), reason: "" });
  };

  async function handleRequestUnavailable() {
      if (!token || !unavailableForm) return;
      const startsAt = new Date(unavailableForm.startsAt);
      const endsAt = new Date(unavailableForm.endsAt);
      if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
          alert("Enter when the time off starts and ends.");
          return;
      }
      if (endsAt <= startsAt) {
          alert("The end must be after the start.");
          return;
      }

      try {
          await requestUnavailability(token, {
              startsAt: startsAt.toISOString(),
              endsAt: endsAt.toISOString(),
              reason: isBlank(unavailableForm.reason) ? null : unavailableForm.reason.trim(),
          });
      } catch (err) {
          showError(err);
          return;
      }
      setUnavailableForm(null);
      await loadUnavailability();
  }

  async function handleWithdraw(id: number) {
      const block = unavailability.find(u => u.id === id);
      const question = block?.status === "approved"
          ? "Withdraw this time off? Sessions can then be booked in it again."
          : "Withdraw this request?";
      if (!token || !confirm(question)) return;
      try {
          await withdrawUnavailability(token, id);
      } catch (err) {
          showError(err);
      }
      await loadUnavailability();
  }

  const handleEventClick = async (clickInfo: EventClickArg) => {
      if (!token) return;

      const event = clickInfo.event;
      const unavailabilityId = unavailabilityIdOf(event);
      if (unavailabilityId !== null) {
          await handleWithdraw(unavailabilityId);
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
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-sm text-gray-600">
          Select a time, or use the button, to ask for time off. An admin approves it; click it to withdraw it.
        </p>
        <button
          type="button"
          onClick={() => {
            const start = new Date();
            start.setHours(start.getHours() + 1, 0, 0, 0);
            const end = new Date(start.getTime() + 60 * 60 * 1000);
            setUnavailableForm({ startsAt: toLocalInput(start), endsAt: toLocalInput(end), reason: "" });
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
          eventClick={handleEventClick}
        />
        <CrudModal
            open={unavailableForm !== null}
            onClose={() => setUnavailableForm(null)}
            onSave={() => void handleRequestUnavailable()}
        >
            <h2 className="text-lg font-bold mb-1">Mark unavailable</h2>
            <p className="text-sm text-gray-600 mb-4">
                Once an admin approves it, no sessions can be booked for you in this time.
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>From</strong>
                <input
                    type="datetime-local"
                    value={unavailableForm?.startsAt ?? ""}
                    onChange={(e) => setUnavailableForm(prev => prev && { ...prev, startsAt: e.target.value })}
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>Until</strong>
                <input
                    type="datetime-local"
                    value={unavailableForm?.endsAt ?? ""}
                    onChange={(e) => setUnavailableForm(prev => prev && { ...prev, endsAt: e.target.value })}
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
            <p className="flex justify-between items-center mb-2">
                <strong>Reason</strong>
                <input
                    value={unavailableForm?.reason ?? ""}
                    maxLength={500}
                    placeholder="Optional"
                    onChange={(e) => setUnavailableForm(prev => prev && { ...prev, reason: e.target.value })}
                    className="border border-gray-200 rounded p-1 w-64"
                />
            </p>
        </CrudModal>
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