import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { CalendarOptions, EventApi, EventContentArg, EventInput } from "@fullcalendar/core";
import type { Course, Session, Unavailability } from "../types";
import { describeRepeat, occurrences } from "./unavailability";

/**
 * Session colours, one per course language. Picked from Tailwind's 700/800 shades as
 * the six that look most different from each other (closest pair: teal/blue at
 * CIEDE2000 23), each with at least 5:1 contrast with the white event text. Typed by
 * the API's language enum, so a new language won't compile until it has a colour.
 */
const LANGUAGE_COLOURS: Record<Course["language"], string> = {
    English: "#075985", // sky-800 (blue)
    Finnish: "#0f766e", // teal-700
    Swedish: "#b45309", // amber-700 (orange)
    Russian: "#7e22ce", // purple-700
    German: "#3f6212", // lime-800 (green)
    French: "#be185d", // pink-700
};

/** For a session whose course isn't loaded. */
const UNKNOWN_COLOUR = "#4b5563"; // gray-600

export function languageColour(language: Course["language"] | undefined): string {
    return language ? LANGUAGE_COLOURS[language] : UNKNOWN_COLOUR;
}

type CalendarSession = Pick<Session, "id" | "courseId" | "location" | "room" | "online" | "startsAt" | "endsAt">;

/** A session as a calendar event, titled by its course and coloured by its language. */
export function sessionToEvent(
    session: CalendarSession,
    course: Course | undefined,
    fallbackTitle = ""
): EventInput {
    return {
        id: String(session.id),
        title: course?.title || fallbackTitle,
        start: session.startsAt,
        end: session.endsAt ?? undefined,
        color: languageColour(course?.language),
        extendedProps: {
            // e.g. "School · LEARN 2 · Online".
            details: [session.location, session.room, session.online && "Online"].filter(Boolean).join(" · "),
            courseId: session.courseId,
        },
    };
}

const UNAVAILABILITY_STATUS = {
    pending: { label: "Awaiting approval", colours: { backgroundColor: "#fef3c7", borderColor: "#b45309", textColor: "#78350f" } }, // amber
    approved: { label: "Approved", colours: { backgroundColor: "#e5e7eb", borderColor: "#4b5563", textColor: "#1f2937" } }, // gray
    rejected: { label: "Rejected", colours: { backgroundColor: "#ffffff", borderColor: "#d1d5db", textColor: "#6b7280" } },
} satisfies Record<Unavailability["status"], unknown>;

/**
 * An instructor's unavailability as calendar events, one per occurrence in [from, to),
 * shaded by its status. `withName` names the instructor, for the admin calendar. They
 * can't be dragged; unavailabilityOf() says which block and occurrence an event is.
 */
export function unavailabilityToEvents(
    unavailability: Unavailability,
    from: Date,
    to: Date,
    { withName = false } = {}
): EventInput[] {
    const { instructor, status, reason } = unavailability;
    const { label, colours } = UNAVAILABILITY_STATUS[status];
    const repeats = describeRepeat(unavailability);
    return occurrences(unavailability, from, to).map(({ start, end }) => ({
        id: `unavailability-${unavailability.id}-${start.getTime()}`,
        title: withName ? `${instructor.firstName} ${instructor.secondName}: unavailable` : "Unavailable",
        start,
        end,
        editable: false,
        ...colours,
        extendedProps: {
            details: [label, repeats && (unavailability.repeat === "daily" ? "Daily" : "Weekly"), reason].filter(Boolean).join(" · "),
            unavailabilityId: unavailability.id,
            occurrence: start.toISOString(),
        },
    }));
}

/** The block and occurrence an event shows, or null for a session. */
export function unavailabilityOf(event: EventApi | EventInput): { id: number; occurrence: string } | null {
    const props = event.extendedProps as { unavailabilityId?: number; occurrence?: string } | undefined;
    return props?.unavailabilityId !== undefined && props.occurrence
        ? { id: props.unavailabilityId, occurrence: props.occurrence }
        : null;
}

const TIME: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

function renderSession(arg: EventContentArg) {
    const { title, start, end } = arg.event;
    const { details: where } = arg.event.extendedProps;

    const times = `${start?.toLocaleTimeString([], TIME)} - ${end?.toLocaleTimeString([], TIME)}`;
    const details = [times, where].filter(Boolean).join(" · ");

    // Two small lines, so a 45-minute lesson (36px on the squashed grid) shows them all.
    // Clipped, so a narrow event can't spill its text into the next day; the tooltip
    // has the lot.
    return (
        <div className="h-full overflow-hidden px-1 py-px text-xs leading-tight" title={`${title}\n${details}`}>
            <div className="truncate font-medium">{title}</div>
            <div className="truncate">{details}</div>
        </div>
    );
}

/** A date as a datetime-local input value (local time, to the minute). */
export function toLocalInput(date: Date): string {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60 * 1000);
    return local.toISOString().slice(0, 16);
}

/** Options shared by the admin, instructor and student calendars. */
export const BASE_CALENDAR_OPTIONS: CalendarOptions = {
    plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
    initialView: "timeGridWeek",
    buttonText: { today: "Today" },
    dayHeaderContent: (arg) =>
        `${arg.text.split(" ")[0]} ${arg.date.getDate()}/${arg.date.getMonth() + 1}`,
    height: "100%",
    allDaySlot: false,
    firstDay: 1,
    slotMinTime: "08:00:00",
    slotMaxTime: "22:00:00",
    slotDuration: "00:15:00",
    // One label an hour: the squashed 15-minute slots are too short for one each.
    slotLabelInterval: "01:00",
    slotLabelFormat: TIME,
    eventTimeFormat: TIME,
    // Overlapping sessions sit side by side, at most two per slot; the rest go behind
    // a "+N more" link that opens a popover.
    slotEventOverlap: false,
    eventMaxStack: 2,
    eventInteractive: true,
    eventContent: renderSession,
};
