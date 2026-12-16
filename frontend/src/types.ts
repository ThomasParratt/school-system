import type { components, paths } from "./api/schema";
import type { RowToggle } from "./lib/calendarFilter";

// ---------------------------------------------------------------------------
// API shapes. These come from backend/openapi.yaml through src/api/schema.d.ts,
// which is generated: after changing the spec, run `npm run gen:api`.
// ---------------------------------------------------------------------------

type Schemas = components["schemas"];

export type Language = Schemas["Language"];
export type Level = Schemas["Level"];
export type User = Schemas["User"];
/** A student as GET /users/me/students lists them, with their courses among the instructor's. */
export type MyStudent = Schemas["MyStudent"];
/** The signed-in user, as login and a password change answer it. */
export type AuthUser = Schemas["AuthSession"]["user"];
export type Role = User["role"];
export type Course = Schemas["Course"];
/** A course as GET /courses lists it, with its enrollment count. */
export type CourseListItem = Schemas["CourseListItem"];
/** A user as GET /users lists it, with their enrollment count. */
export type UserListItem = Schemas["UserListItem"];
export type CourseWithInstructor = Schemas["CourseWithInstructor"];
export type Session = Schemas["ClassSession"];
export type Location = Schemas["Location"];
export type Room = Schemas["Room"];
/** A session on the room schedule, with its course, instructor and (one-to-one) student. */
export type ScheduledSession = Schemas["ScheduledSession"];
export type Enrollment = Schemas["Enrollment"];
export type AttendanceStatus = Schemas["AttendanceStatus"];
/** A student on a session's register, with their mark (null when not marked yet). */
export type AttendanceEntry = Schemas["AttendanceEntry"];
export type AttendanceUpdateBody = Schemas["AttendanceUpdate"];
export type PageMeta = Schemas["PageMeta"];
/** Time an instructor has asked not to teach, with an admin's decision. */
export type Unavailability = Schemas["Unavailability"];
export type UnavailabilityStatus = Schemas["UnavailabilityStatus"];
export type UnavailabilityRepeat = Schemas["UnavailabilityRepeat"];

type Method = "get" | "post" | "patch" | "delete";
type JsonBody<T> = T extends { content: { "application/json": infer B } } ? B : never;

/** The JSON body an operation answers with, e.g. ApiResponse<"/courses", "get">. */
export type ApiResponse<P extends keyof paths, M extends Method & keyof paths[P], S extends number = 200> =
    paths[P][M] extends { responses: infer R }
        ? S extends keyof R ? JsonBody<R[S]> : never
        : never;

/** The JSON body an operation takes, e.g. ApiRequest<"/courses", "post">. */
export type ApiRequest<P extends keyof paths, M extends Method & keyof paths[P]> =
    paths[P][M] extends { requestBody?: infer B } ? JsonBody<NonNullable<B>> : never;

/** The query string an operation takes, e.g. ApiQuery<"/users", "get">. */
export type ApiQuery<P extends keyof paths, M extends Method & keyof paths[P]> =
    paths[P][M] extends { parameters: { query?: infer Q } } ? NonNullable<Q> : never;

/** An enrollment from GET /courses/{id}/enrollments, with its student. */
export type CourseEnrollment = ApiResponse<"/courses/{id}/enrollments", "get">["data"][number];
/** An enrollment from GET /users/{id}/enrollments, with its course. */
export type UserEnrollment = ApiResponse<"/users/{id}/enrollments", "get">["data"][number];

export type UserListQuery = ApiQuery<"/users", "get">;
export type CourseListQuery = ApiQuery<"/courses", "get">;
export type SessionListQuery = ApiQuery<"/sessions", "get">;

export type LoginResponse = ApiResponse<"/auth/login", "post">;
export type ChangePasswordResponse = ApiResponse<"/users/me/password", "post">;
export type ChangePasswordBody = ApiRequest<"/users/me/password", "post">;

export type CreateUserBody = ApiRequest<"/users", "post">;
export type UpdateUserBody = ApiRequest<"/users/{id}", "patch">;
export type CreateCourseBody = ApiRequest<"/courses", "post">;
export type UpdateCourseBody = ApiRequest<"/courses/{id}", "patch">;
export type CreateSessionBody = ApiRequest<"/courses/{id}/sessions", "post">;
export type UpdateSessionBody = ApiRequest<"/sessions/{id}", "patch">;
/** The instructor's own session update: the same fields, but no ignoreConflicts. */
export type UpdateMySessionBody = ApiRequest<"/users/me/sessions/{id}", "patch">;
export type CreateLocationBody = ApiRequest<"/locations", "post">;
export type UpdateLocationBody = ApiRequest<"/locations/{id}", "patch">;
export type CreateRoomBody = ApiRequest<"/rooms", "post">;
export type UpdateRoomBody = ApiRequest<"/rooms/{id}", "patch">;
export type RoomSchedule = ApiResponse<"/rooms/schedule", "get">["data"];
export type UnavailabilityRequestBody = ApiRequest<"/users/me/unavailability", "post">;
export type UnavailabilityQuery = ApiQuery<"/unavailability", "get">;
export type UnavailabilityDecision = ApiRequest<"/unavailability/{id}", "patch">;
export type UnblockBody = ApiRequest<"/users/me/unavailability/{id}/unblock", "post">;

/**
 * An error body. Looser than the spec's Error schema on purpose: a failed request
 * may not have reached the API at all (a proxy or network error).
 */
export type ApiErrorResponse = {
    error?: {
        message?: string;
        code?: string;
    };
};

// ---------------------------------------------------------------------------
// UI state. Not API shapes: what the admin forms hold while editing.
// ---------------------------------------------------------------------------

/** The add/edit form for a student or instructor; enrollments are the user's courses. */
export type UserForm = Partial<CreateUserBody> & { enrollments?: Course[] };

/** The add/edit form for a location. */
export type LocationForm = {
    name: string;
    address: string;
};

/** The add/edit form for a course; enrollments are its students. */
export type CourseForm = Partial<CreateCourseBody> & { enrollments?: User[] };

/** How an admin list is laid out: a short box on the dashboard, or a tab of its own. */
export type ListVariant = "compact" | "full";

/** Layout props shared by the admin lists. */
export type ListLayoutProps = {
    variant?: ListVariant;
    /** On the dashboard, makes the rows toggle the calendar filter. */
    selection?: RowToggle;
}

export type CoursesProps = ListLayoutProps & {
    token: string | null;
    users: User[];
    refreshCourses: () => Promise<void>;
}

export type MyCoursesProps = {
    token: string | null;
    courses: Course[];
    /** Makes the rows toggle the dashboard's calendar filter. */
    selection: RowToggle;
}

export type UsersProps = ListLayoutProps & {
    token: string | null;
    courses: Course[];
    refreshUsers: () => Promise<void>;
}

export type MyStudentsProps = {
    token: string | null;
    users: MyStudent[];
    courses: Course[];
    /** Makes the rows toggle the dashboard's calendar filter. */
    selection: RowToggle;
}

export type CalendarProps = {
    token: string | null;
    courses: Course[];
    sessions: Session[];
    refreshSessions: () => Promise<void>;
};

export type MyLessonsProps = {
    token: string | null;
    /** The student's courses, each with who teaches it (GET /users/me/courses). */
    courses: CourseWithInstructor[];
    sessions: Session[];
};
