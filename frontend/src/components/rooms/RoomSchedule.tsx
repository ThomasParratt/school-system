import { useEffect, useState } from "react";
import { getRoomSchedule } from "../../services/roomService";
import type { RoomSchedule as Schedule, ScheduledSession } from "../../types";
import { languageColour } from "../../lib/calendar";
import { showError } from "../../lib/errors";

// The day's rooms side by side on a time grid, to print for the school's noticeboard.
// Based on the day_schedule project.

const DEFAULT_START_HOUR = 8;
const DEFAULT_END_HOUR = 20;
const PX_PER_HOUR = 52;
const PX_PER_MIN = PX_PER_HOUR / 60;

/** A date as YYYY-MM-DD in the browser's time zone. */
function toDateValue(date: Date): string {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000);
    return local.toISOString().slice(0, 10);
}

function addDays(day: string, days: number): string {
    const date = new Date(`${day}T12:00:00`);
    date.setDate(date.getDate() + days);
    return toDateValue(date);
}

/** e.g. "Monday 7 December 2026". */
function formatHeading(day: string): string {
    return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        .format(new Date(`${day}T12:00:00`));
}

const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
const formatTime = (iso: string) => TIME.format(new Date(iso));

/** Minutes after midnight, local time. */
function minutesOfDay(iso: string): number {
    const date = new Date(iso);
    return date.getHours() * 60 + date.getMinutes();
}

/** 08:00–20:00, widened to whole hours if a session starts earlier or ends later. */
function hourRange(sessions: ScheduledSession[]): { start: number; end: number } {
    let start = DEFAULT_START_HOUR;
    let end = DEFAULT_END_HOUR;
    for (const session of sessions) {
        start = Math.min(start, Math.floor(minutesOfDay(session.startsAt) / 60));
        // A session ending after midnight runs to the end of the day.
        const endMinutes = new Date(session.endsAt).getDate() !== new Date(session.startsAt).getDate()
            ? 24 * 60
            : minutesOfDay(session.endsAt);
        end = Math.max(end, Math.ceil(endMinutes / 60));
    }
    return { start, end };
}

function SessionBlock({ session, startHour }: { session: ScheduledSession; startHour: number }) {
    const top = (minutesOfDay(session.startsAt) - startHour * 60) * PX_PER_MIN;
    const minutes = (new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60000;
    const height = Math.max(minutes * PX_PER_MIN, 18);
    // A single lesson only has room for two lines.
    const short = minutes < 60;
    const people = session.student ? `${session.instructor} and ${session.student}` : session.instructor;
    const time = `${formatTime(session.startsAt)}–${formatTime(session.endsAt)}`;

    return (
        <div
            className="absolute left-1 right-1 overflow-hidden rounded px-1.5 py-0.5 text-[11px] leading-tight text-white"
            style={{ top, height, backgroundColor: languageColour(session.language) }}
            title={`${session.course}\n${people}\n${time}${session.online ? "\nOnline" : ""}`}
        >
            {session.online && (
                <span className="float-right ml-1 rounded bg-white/25 px-1 text-[9px] font-semibold uppercase tracking-wide">
                    Online
                </span>
            )}
            <div className="truncate font-semibold">{session.course}</div>
            {short ? (
                <div className="truncate">{time} · {people}</div>
            ) : (
                <>
                    <div className="truncate">{people}</div>
                    <div className="truncate opacity-90">{time}</div>
                </>
            )}
        </div>
    );
}

export default function RoomSchedule({ token }: { token: string | null }) {
    const [date, setDate] = useState(() => toDateValue(new Date()));
    const [schedule, setSchedule] = useState<Schedule | null>(null);

    useEffect(() => {
        if (!token || !date) return;
        let stale = false;
        getRoomSchedule(token, date)
            .then(res => { if (!stale) setSchedule(res.data); })
            .catch(err => { if (!stale) showError(err); });
        return () => { stale = true; };
    }, [token, date]);

    // The answer for another day may still be on screen while the new one loads.
    const shown = schedule?.date === date ? schedule : null;
    const sessions = shown?.sessions ?? [];
    const { start, end } = hourRange([...sessions, ...(shown?.unassigned ?? [])]);
    const hours = Array.from({ length: end - start }, (_, i) => start + i);
    const button = "rounded border border-gray-300 bg-white px-3 py-1 hover:bg-gray-100 cursor-pointer";

    return (
        <div className="flex flex-1 min-h-0 flex-col text-left print:block">
            <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
                <button type="button" className={button} onClick={() => setDate(prev => addDays(prev, -1))} aria-label="Previous day">‹</button>
                <input
                    type="date"
                    aria-label="Date"
                    value={date}
                    onChange={(e) => e.target.value && setDate(e.target.value)}
                    className="rounded border border-gray-300 bg-white px-2 py-1"
                />
                <button type="button" className={button} onClick={() => setDate(prev => addDays(prev, 1))} aria-label="Next day">›</button>
                <button type="button" className={button} onClick={() => setDate(toDateValue(new Date()))}>Today</button>
                <button
                    type="button"
                    onClick={() => window.print()}
                    className="ml-auto rounded bg-indigo-600 px-3 py-1 text-white hover:bg-indigo-400 cursor-pointer"
                >
                    Print
                </button>
            </div>

            <h1 className="mb-3 text-xl font-semibold">Room Schedule – {formatHeading(date)}</h1>

            {shown && shown.rooms.length === 0 ? (
                <p className="text-gray-600">No rooms yet. Admins add them on the Locations tab.</p>
            ) : (
                <div className="min-h-0 flex-1 overflow-auto print:overflow-visible">
                    <div className="room-schedule min-w-[640px] bg-white">
                        {/* Room names */}
                        <div className="sticky top-0 z-10 ml-12 flex bg-white">
                            {shown?.rooms.map(room => (
                                <div key={room.id} className="flex-1 border border-gray-300 py-1 text-center font-bold">
                                    {room.name}
                                </div>
                            ))}
                        </div>

                        <div className="flex">
                            {/* Times */}
                            <div className="w-12 shrink-0">
                                {hours.map(hour => (
                                    <div key={hour} className="pr-1 text-right text-xs font-bold" style={{ height: PX_PER_HOUR }}>
                                        {`${String(hour).padStart(2, "0")}:00`}
                                    </div>
                                ))}
                            </div>

                            {/* One column per room */}
                            <div className="relative flex flex-1" style={{ height: hours.length * PX_PER_HOUR }}>
                                {shown?.rooms.map(room => (
                                    <div key={room.id} className="relative flex-1 border-l border-r border-gray-300">
                                        {hours.slice(1).map((hour, i) => (
                                            <div
                                                key={hour}
                                                className="absolute left-0 right-0 border-b border-gray-200"
                                                style={{ top: (i + 1) * PX_PER_HOUR }}
                                            />
                                        ))}
                                        {sessions
                                            .filter(session => session.roomId === room.id)
                                            .map(session => <SessionBlock key={session.id} session={session} startHour={start} />)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>

                    {shown && shown.unassigned.length > 0 && (
                        <div className="mt-4 print:hidden">
                            <h2 className="font-semibold">At the school without a room</h2>
                            <p className="text-sm text-gray-600">Saved before rooms existed. Give each a room in the calendar.</p>
                            <ul className="mt-1 text-sm">
                                {shown.unassigned.map(session => (
                                    <li key={session.id}>
                                        {formatTime(session.startsAt)}–{formatTime(session.endsAt)} {session.course} ({session.instructor})
                                        {session.online ? ", online" : ""}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
