import { useState } from "react";
import edit from "../../../assets/edit.png";
import type { CalendarProps, Course, Session } from "../../types";
import CrudModal from "../admin/CrudModal";
import { locationError, toSessionUpdate } from "../../lib/validation";
import { saveWithScheduleCheck } from "../../lib/scheduleSave";
import { useLocations } from "../../hooks/useLocations";
import SessionPlaceFields from "../SessionPlaceFields";
import { useRooms } from "../../hooks/useRooms";
import { useAttendance } from "../../hooks/useAttendance";
import AttendanceFields from "../AttendanceFields";
import { updateSession } from "../../services/sessionService";
import LessonList from "../LessonList";
import LessonCourseSelect from "../LessonCourseSelect";
import { useLessonCourse } from "../../hooks/useLessonCourse";
import ScrollArea from "../ScrollArea";

export default function MyLessons({ token, courses, sessions, refreshSessions }: CalendarProps) {
    const [selectedSession, setSelectedSession] = useState<Session | null>(null);
    const [editForm, setEditForm] = useState<Partial<Session>>({});
    const { locations } = useLocations(token);
    const rooms = useRooms(token);
    const attendance = useAttendance(token, selectedSession?.id, true);
    const lessons = useLessonCourse(courses, sessions);

    const getCourseTitle = (courseId?: number) =>
        courseId === undefined
        ? ""
        : courses.find((course: Course) => course.id === courseId)?.title ?? "";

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
        setSelectedSession(null);
    }

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center gap-2 mb-6">
                <h1 className="text-xl font-bold shrink-0">My Lessons</h1>
                {courses.length > 1 && (
                    <LessonCourseSelect
                        courses={courses}
                        value={lessons.courseId}
                        onChange={lessons.setCourseId}
                    />
                )}
            </div>
            <ScrollArea>
                <LessonList
                    sessions={lessons.sessions}
                    getCourseTitle={getCourseTitle}
                    renderItem={(session, label) => (
                        <div className="flex justify-between items-center gap-3 px-2 py-1">
                            {label}
                            <button
                                type="button"
                                aria-label="Edit"
                                onClick={() => {
                                    setSelectedSession(session);
                                    setEditForm({
                                        locationId: session.locationId,
                                            roomId: session.roomId,
                                            online: session.online,
                                        content: session.content ?? "",
                                        homework: session.homework ?? ""
                                    });
                                }}
                                className="shrink-0 rounded cursor-pointer hover:opacity-70 focus-visible:outline-2 focus-visible:outline-indigo-600"
                            >
                                <img src={edit} alt="" className="w-5 h-5" />
                            </button>
                        </div>
                    )}
                />
            </ScrollArea>
            <CrudModal
                open={!!selectedSession}
                onClose={() => setSelectedSession(null)}
                onSave={() =>
                    handleUpdateSession(selectedSession!.id)
                }
            >
                <h2 className="text-lg font-bold mb-4">
                    {`${getCourseTitle(selectedSession?.courseId)}`}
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
    );
}