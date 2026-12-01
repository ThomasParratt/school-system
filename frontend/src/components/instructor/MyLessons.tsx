import { useState } from "react";
import edit from "../../../assets/edit.png";
import type { CalendarProps, Course, Session } from "../../types";
import CrudModal from "../admin/CrudModal";
import { locationError, toSessionUpdate } from "../../lib/validation";
import { showError } from "../../lib/errors";
import { updateSession } from "../../services/sessionService";

export default function MyLessons({ token, courses, sessions, refreshSessions }: CalendarProps) {
    const [selectedSession, setSelectedSession] = useState<Session | null>(null);
    const [editForm, setEditForm] = useState<Partial<Session>>({});

    const getCourseTitle = (courseId?: number) =>
        courseId === undefined
        ? ""
        : courses.find((course: Course) => course.id === courseId)?.title ?? "";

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
            setSelectedSession(null);
        } catch (err) {
            showError(err);
        }
    }

    return (
        <div className="flex flex-col flex-1 min-h-0">
            <div className="flex justify-between items-center mb-6">
                <h1 className="text-xl font-bold">My Lessons</h1>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto">
                <ol>
                    {[...sessions]
                        .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())
                        .map(session => (
                            <li
                            key={session.id}
                            className="flex justify-between items-center mb-2"
                            >
                            <div className="flex items-center gap-4">
                                <span>{getCourseTitle(session.courseId)}</span>
                                <span>
                                {new Date(session.startsAt).toLocaleString("en-GB", {
                                    dateStyle: "short",
                                    timeStyle: "short",
                                    hour12: false,
                                })}
                                </span>
                            </div>

                            <div className="flex items-center gap-3">
                                <button
                                    type="button"
                                    aria-label="Edit"
                                    onClick={() => {
                                        setSelectedSession(session);
                                        setEditForm({
                                            location: session.location,
                                            content: session.content ?? "",
                                            homework: session.homework ?? ""
                                        });
                                    }}
                                    className="rounded cursor-pointer hover:opacity-70 focus-visible:outline-2 focus-visible:outline-indigo-600"
                                >
                                    <img src={edit} alt="" className="w-5 h-5" />
                                </button>
                            </div>
                            </li>
                    ))}
                </ol>
            </div>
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
    );
}