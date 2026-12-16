import type { Session } from "../types";

type TimedSession = Pick<Session, "startsAt" | "endsAt">;

const byStart = (a: TimedSession, b: TimedSession) =>
    new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime();

/**
 * Splits sessions into those not yet over (soonest first) and those that are (most
 * recent first). A lesson in progress counts as upcoming; one without an end time is
 * over once it has started.
 */
export function splitLessons<T extends TimedSession>(sessions: T[], now = new Date()) {
    const upcoming: T[] = [];
    const past: T[] = [];
    for (const session of sessions) {
        const end = new Date(session.endsAt ?? session.startsAt);
        (end >= now ? upcoming : past).push(session);
    }
    upcoming.sort(byStart);
    past.sort((a, b) => byStart(b, a));
    return { upcoming, past };
}

const LESSON_START: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
};

/** A lesson's start, short enough for one line, e.g. "Mon 30 Nov, 12:00". */
export function formatLessonStart(startsAt: string): string {
    return new Date(startsAt).toLocaleString("en-GB", LESSON_START);
}

/**
 * A lesson's details as a student sees them, for DetailsModal, with who teaches the
 * course when it is known. Rows left undefined are hidden.
 */
export function lessonDetailRows(
    session: Pick<Session, "location" | "online" | "room" | "content" | "homework">,
    instructor?: { firstName: string; secondName: string }
): [string, string | undefined][] {
    return [
        ["Instructor", instructor && `${instructor.firstName} ${instructor.secondName}`],
        ["Location", session.location ?? ""],
        ["Online", session.online ? "Yes, join online" : undefined],
        ["Room", session.room ?? undefined],
        ["Content", session.content ?? ""],
        ["Homework", session.homework ?? ""],
    ];
}
