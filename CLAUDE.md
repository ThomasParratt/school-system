# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Layout

Two separate npm projects, `backend/` (Express 5 + Prisma + PostgreSQL) and `frontend/` (React 19 + Vite + Tailwind 4), each with its own `package.json` and lockfile. The root `package.json` only holds repo tooling (Husky, commitlint, secretlint, lint-staged). Run `npm install` in all three.

## Commands

Full dev stack (frontend :5173, backend :3000, Swagger UI at :3000/docs, dev DB :5432, test DB :5433):
```bash
docker compose -f docker-compose.dev.yml up --build
```
The backend container migrates and seeds on start (`npm run dev:docker`); the seeded admin is `admin@school.local` / `password123`.

Backend (`cd backend`):
```bash
npm test                                             # all tests (vitest run)
npx vitest run tests/integration/courses/getCourse.test.ts   # one file
npx vitest run -t "should return requested course"   # one test by name
npm run build                                        # tsc
npx prisma migrate dev --name <name>                 # new migration after editing prisma/schema.prisma
```
Tests need the test database: `docker compose -f docker-compose.dev.yml up -d db_test`. They read `backend/.env.test`, and `tests/globalSetup.ts` runs `prisma migrate deploy` against it first.

Frontend (`cd frontend`):
```bash
npm run lint
npm run build      # tsc -b && vite build
npm run gen:api    # regenerate src/api/schema.d.ts from backend/openapi.yaml
```

Root: `npm run typecheck` (both apps), `npm test` (backend tests).

## Architecture

### `backend/openapi.yaml` is the contract, enforced at runtime
`src/app.ts` mounts `express-openapi-validator` (`src/lib/openapiValidation.ts`) before all routers. Every request is checked against the spec (bearer token, the operation's roles from `security: - bearerAuth: [admin]`, path params, query and body) before a route runs. A route missing from the spec answers 404. Consequences:
- **A new or changed endpoint must be added to `openapi.yaml` first**, including its roles.
- Routes don't re-validate shape. They only enforce rules the spec can't express, such as `endsAt` after `startsAt`, ownership checks, and DB lookups. `requireAuth`/`requireRole` in routes are a second check.
- Validator errors are mapped to the API's error shape `{ error: { message, code } }`. Use `errorResponse()` from `src/lib/validation.ts` for errors in routes. Success bodies are `{ data: ... }`.
- Integration tests assert `expect(response).toSatisfyApiSpec()` (jest-openapi, set up in `tests/setup.ts`), so responses must match the spec too.

### Frontend types are generated from the same spec
`frontend/src/api/schema.d.ts` is generated (`npm run gen:api`). Don't edit it by hand. After any `openapi.yaml` change, regenerate it and commit it, or CI fails. `frontend/src/types.ts` derives the app's types from it (`ApiResponse<"/courses", "get">`, `ApiRequest<...>`).

### List ordering
Every list endpoint must use an explicit order from `src/lib/order.ts` (`USER_ORDER`, `COURSE_ORDER`, `SESSION_ORDER`, `LOCATION_ORDER`, `ROOM_ORDER`), or `byName`/`byStart` when combining rows in code. `tests/integration/ordering/listOrder.test.ts` covers this.

### Locations and the schedule check
Sessions have a `locationId` (a `Location` row that admins manage on the Locations tab): where the instructor is, also when the session is `online`. The API also answers `location`, the location's name, for display. A session's `endsAt` defaults to 45 minutes (one lesson) after `startsAt`.

Creating or moving a session (`POST /courses/{id}/sessions`, `PATCH /sessions/{id}`, `PATCH /users/me/sessions/{id}`) runs `checkSchedule` (`src/lib/schedule.ts`) against the instructor's other sessions. It answers 409 `INSTRUCTOR_DOUBLE_BOOKED` for an overlap, `INSTRUCTOR_UNAVAILABLE` for time in an approved `Unavailability` of theirs (instructors ask at `POST /users/me/unavailability`; admins decide at `PATCH /unavailability/{id}`, which answers 409 `SESSIONS_DURING_UNAVAILABILITY` when they already teach in it), or `INSUFFICIENT_TRAVEL_TIME` when the earlier or later session that day is somewhere the instructor can't reach with `TRAVEL_BUFFER_MINUTES` (10) to spare. Giving a course a new instructor (`PATCH /courses/{id}`) runs the same check on each of its sessions that hasn't ended (`checkReassignment`). Admins can resend with `ignoreConflicts: true`; instructors can't. Unavailability can repeat daily or weekly (`repeat`, `repeatUntil`, a school date, or for ever) and instructors can unblock single occurrences (`skippedStarts`): always go through `occurrencesOverlapping` (`src/lib/unavailability.ts`), which steps in school days so the time of day survives daylight saving. The frontend lays out occurrences the same way in local time (`lib/unavailability.ts`). The school is a fixed location (`isSchool`, made by a migration): the API can rename it and change its address, but can't move the flag to another location or delete it (`SCHOOL_LOCATION`). The test setup empties the tables after migrating, so tests create their own school.

Sessions at the school, online or not, are booked into one of the school's rooms (`roomId`, `Room` model); other sessions have none. `planSession` (`src/lib/sessions.ts`) enforces this (`ROOM_REQUIRED`, `ROOM_NOT_ALLOWED`) and blocks double-booking a room with 409 `ROOM_BOOKED`, which `ignoreConflicts` doesn't override. Sessions saved before rooms existed only need a room once their place, room or time changes. `GET /rooms/schedule?date=` answers one day's rooms and sessions for the printable room schedule (`components/rooms/RoomSchedule.tsx`), which admins and instructors open from a header tab.

Travel times and address lookups come from Digitransit (`src/lib/travel.ts`): public transport or walking, whichever arrives first. It needs `DIGITRANSIT_API_KEY`. Without the key, or when Digitransit can't answer, the change is saved and the response carries `warnings`, which the frontend shows. Tests never call Digitransit: `tests/setup.ts` unsets the key, and tests install `FakeTravelService` with `useFakeTravel()` (`tests/integration/helpers/travel.ts`).

### Auth and roles
Roles are `admin`, `instructor` and `student` (Prisma `Role` enum, `AUTH_ROLES` in `src/lib/auth.ts`). The JWT payload is `{ id, role, mustChangePassword }` and expires after 1h. `JWT_SECRET` must be set or the backend won't start. The frontend keeps the token in `AuthContext`, and `components/Login.tsx` renders `AdminDash`, `InstructorDash` or `StudentDash` based on the role.

Users an admin creates (`POST /users`) get `mustChangePassword = true`. While their token carries it, the validator answers 403 `PASSWORD_CHANGE_REQUIRED` to every operation except those marked `x-allowed-before-password-change: true` in the spec (only `POST /users/me/password`, which returns a fresh token). The frontend shows `ChangePassword` instead of the dashboard until then. Seeded and factory users default to `false`. Instructor- and student-facing endpoints are scoped to the caller, for example `/users/me/...`.

### Frontend → backend
Services in `frontend/src/services/` call `/api/...`. The Vite dev server proxies `/api` to `http://backend:3000` and strips the prefix, and `nginx.conf` does the same in production. Admin CRUD screens share `hooks/useCrud.ts` with `CrudList`/`CrudModal`. Admin and instructor dashboards have header tabs (`HeaderTabs`), with the open tab kept in the URL as `?tab=` (`useTabParam` in `lib/tabs.ts`).

### Tests
The backend tests are integration tests (apart from `tests/unit/digitransit.test.ts`, which checks the Digitransit client with `fetch` faked): supertest against the exported `app` (`src/app.ts`; `src/index.ts` only calls listen). They run serially (`fileParallelism: false`) against the real test DB. Build data with `tests/integration/factories/*`, get tokens with `helpers/auth.ts` (`loginAsAdmin` etc.; factory users have the password `password`), and call `cleanupTestData()` in `afterEach`.

## Git hooks and CI

- pre-commit: secretlint on staged files, and ESLint (`--max-warnings 0`) on staged frontend files.
- commit-msg: Conventional Commits, e.g. `feat(courses): add enrolment limit`.
- pre-push: `npm run typecheck`, then the backend tests (the test DB must be running on :5433).
- CI (`.github/workflows/ci.yml`): the backend tests on Postgres 15, plus frontend checks (gen:api diff, lint, build). The EC2 deploy job is commented out.
