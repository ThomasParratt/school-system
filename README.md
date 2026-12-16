<p align="center">
  <img src="frontend/public/favicon.svg" alt="Classdesk logo" width="96">
</p>

<h1 align="center">Classdesk</h1>

Classdesk is a full-stack enterprise web application designed to simplify how a school manages its courses, class sessions, and student enrollments. The project was inspired by direct feedback from students and staff at a local language school to fix real administrative headaches. 

The platform supports strict role-based access control (RBAC) with completely separate dashboards and permissions for Administrators, Instructors, and Students.

**Status:** the core features are complete and covered by integration tests, but the app isn't deployed to production yet. Next up: moving the JWT into an HttpOnly cookie, serving production over HTTPS, and soft-deleting users (see the roadmap below).


---

## 🛠️ The Tech Stack

* **Frontend:** React, TypeScript, Vite, React Router, Tailwind CSS
* **Backend:** Node.js, Express, Prisma ORM
* **Database:** PostgreSQL (with a separate PostgreSQL instance for isolated testing)
* **External APIs:** Digitransit (Finland's journey planner: GraphQL routing and address geocoding)
* **DevOps & Tooling:** Docker, Docker Compose, GitHub Actions, Vitest, OpenAPI/Swagger

---

## 🚦 Key Features & Roles

### 1. Authentication
* Users log in with email and password and receive a JWT (valid for 1 hour). The login response includes the user's role, and the frontend shows the matching dashboard (Admin, Instructor, or Student).
* **First-login password change:** an administrator sets the password when creating an account, so the new user must choose their own the first time they log in. Until they do, the API refuses every request except `POST /users/me/password` (403 `PASSWORD_CHANGE_REQUIRED`), and the frontend shows a change-password screen instead of the dashboard.

### 2. Administrator Dashboard
* Full CRUD operations for managing users, creating courses, and scheduling class sessions.
* Handles student-to-course enrollments via database join tables.
* Tabs for the overview, each list, locations, unavailability requests and the room schedule. The open tab is kept in the URL (`?tab=students`), so a refresh or the back button keeps it.
* The user, course and session lists are paginated and searchable, and sessions can be filtered by date range.
* Sessions are added on a weekly calendar: pick a location, whether it is online, a room at the school, and a length of one lesson (45 minutes) or a double lesson. Drag and resize to move them; a session's popup says who teaches it. The time grid is compact, so most of a teaching day fits on screen.
* **Calendar filter:** click instructors, students or courses in the Overview boxes to narrow the calendar to their sessions. Rows in one box widen the filter (instructor A *or* B), and boxes narrow each other (that instructor's sessions *with* that student). A line above the calendar spells out the filter and says when nothing matches.
* **Attendance:** a session's pop-up lists every enrolled student, to mark as present, absent or cancelled too late.
* **Locations and rooms:** admins add the places lessons are taught from, by street address, and the school's rooms. The school itself is a fixed location that can be renamed and given an address but not deleted.

### 3. Instructor Dashboard
* A personal dashboard featuring a weekly calendar of their taught courses, lessons, and assigned students. My Lessons lists upcoming lessons first, with the next one highlighted and past lessons collapsed, and can be narrowed to one course.
* Instructors can click on any of their sessions to change its location, room, online setting, lesson content or homework, and take attendance, without needing admin permissions. The same scheduling rules apply to them, but they can't override a conflict.
* Clicking students in My Students or courses in My Courses narrows the calendar the same way as on the admin Overview.
* Instructors mark time they can't work by selecting it on their calendar (or with **Mark unavailable**), with an optional reason. It can repeat every day or week, until a given date or with no end, but can't start in the past. It shows as awaiting approval until an admin decides. Clicking it unblocks it: just that occurrence, it and every later one, or all of it. A rejected request shows a notice with the admin's reason until the instructor dismisses it.

### 4. Student Dashboard
* A read-only interface displaying enrolled courses, upcoming lessons, and homework tasks, with past lessons collapsed and a dropdown to list one course's lessons. A lesson's details say who teaches it, which room it is in and whether it is online.
* Clicking courses in My Courses narrows the calendar to them.

### 5. Scheduling Rules
Every new or moved session, and every course given to a different instructor, is checked against the instructor's other sessions:
* **No double booking:** an instructor can't teach two sessions at once.
* **Unavailability:** no session can be booked in time off of theirs that an admin approved. Admins decide requests on the Unavailability tab, whose header badge counts those awaiting a decision. Rejecting needs a reason for the instructor; approving time the instructor already teaches in asks for confirmation first. Selecting instructors on the Overview also shows their time off on the calendar.
* **Travel time:** when the session before or after it on the same day is somewhere else, there must be time to get there by public transport or on foot, whichever is quicker, plus a 10-minute buffer. Journeys come from the [Digitransit](https://digitransit.fi/en/developers/) API, and addresses are checked against its geocoder, so a made-up address is rejected.
* **Rooms:** a session at the school needs a room, online or not, and a room can't hold two sessions at once.

Admins see why a change conflicts and can save anyway (except for a booked room); instructors can't. When Digitransit can't be reached, the change is saved with a warning that travel time wasn't checked.

### 6. Printable Room Schedule
* A daily timetable with one column per room, for admins and instructors: each session's course, instructor, one-to-one student and an Online tag, coloured by language.
* Pick a day and print it as a single A4 landscape page for the noticeboard.

---

## 📦 Project Structure

```text
school-system/
├── backend/
│   ├── bruno/                 # Bruno collections for testing API endpoints
│   ├── prisma/                # Database schema, migrations and seed script
│   ├── src/                   # Express app: routes, middleware and shared lib code
│   ├── tests/                 # Vitest integration tests (run against the test database)
│   └── openapi.yaml           # API contract, validated on every request
├── frontend/
│   └── src/
│       ├── api/               # Types generated from backend/openapi.yaml
│       ├── components/        # Separate UI folders for Admin, Instructor, Student and the room schedule
│       └── services/          # API calls to the backend
├── infra/                     # Infrastructure (Terraform) for the AWS deployment
├── docker-compose.dev.yml     # Docker setup for local development
├── docker-compose.prod.yml    # Hardened Docker setup for production
└── README.md
```

---

## 🚀 How to Run the App Locally

### 1. Environment Files
Before running the project, create a `.env` file in the repository root. Docker Compose reads these values when it starts the PostgreSQL containers and backend:

```dotenv
POSTGRES_USER=postgres
POSTGRES_PASSWORD=replace-with-a-local-password
POSTGRES_DB=app
JWT_SECRET=replace-with-a-long-random-secret
# Optional: travel-time checks and address lookups. Without it, sessions are saved with
# a warning that travel time wasn't checked. Get a key at https://portal-api.digitransit.fi/
DIGITRANSIT_API_KEY=
```


### 2. Run with Docker Compose
To build the images and spin up the frontend, backend, and databases all at once, run:

```bash
docker compose -f docker-compose.dev.yml up --build
```

This will automatically initialize the following local URLs:
* **Frontend client:** `http://localhost:5173`
* **Backend API engine:** `http://localhost:3000`
* **Swagger/OpenAPI UI:** `http://localhost:3000/docs`
* **Main PostgreSQL Database:** `localhost:5432`
* **Test PostgreSQL Database:** `localhost:5433`

`backend/openapi.yaml` is the API contract, not only its documentation: every request is checked against it (token, role, path params and body) before it reaches a route, so a new or changed route must be described there first. Rules the spec cannot express, such as `endsAt` after `startsAt` or checks that need the database, stay in the route.

The frontend's API types come from the same file: `frontend/src/api/schema.d.ts` is generated from it. After changing `openapi.yaml`, run `npm run gen:api` in `frontend/` and commit the result; CI fails if the two are out of step.

To stop the containers and shut down the network safely, run:
```bash
docker compose -f docker-compose.dev.yml down
```

### 3. Log in as the Seeded Administrator

The development setup seeds an administrator account when the backend starts. For local development, open the frontend at [http://localhost:5173](http://localhost:5173) and use:

| Field | Value |
| --- | --- |
| Email | `admin@school.local` |
| Password | `password123` |

After logging in, the administrator dashboard provides access to user, course,
session, and enrollment management.

The seeded accounts are not asked to change their password. Accounts you create from the
administrator dashboard are: log in as one to see the first-login password change.

The seed also gives the school an example address (change it on the Locations tab) and adds
its five rooms: LEARN 2, SPEAK 5, THINK 6, TRAIN 2 and WRITE 2.

### 4. Simulating Production
To run the production-optimized build as a background process, run:
```bash
docker compose -f docker-compose.prod.yml up --build -d
```

---

## 🛡️ Testing & CI/CD Pipeline

### Automated Backend Tests
The backend tests are integration tests written with **Vitest** and supertest. Each one sends real HTTP requests to the Express app and checks the response against `openapi.yaml`. To keep your development data safe from pollution, the test suite automatically directs its queries to a completely separate test database running on port `5433`. The tests never call Digitransit: they use a fake travel service with set journey times.

To run the tests manually, start the test database, then run them from the backend directory:
```bash
docker compose -f docker-compose.dev.yml up -d db_test
cd backend
npm test
```

### Git Hooks
Run `npm install` once in the repository root to install the Git hooks (Husky):

- **pre-commit:** scans staged files for secrets (secretlint) and lints staged frontend files (ESLint).
- **commit-msg:** checks the message follows [Conventional Commits](https://www.conventionalcommits.org/), e.g. `feat(courses): add enrolment limit`.
- **pre-push:** type checks the backend and frontend, then runs the backend tests. Start the test database first with `docker compose -f docker-compose.dev.yml up -d db_test`.

### GitHub Actions (CI)
The workflow script inside `.github/workflows/ci.yml` runs automatically on every pull request and push to the `main` branch. It has two jobs:

- **Backend tests:** spins up PostgreSQL 15, installs Node modules, generates the Prisma client, and runs the Vitest test suite.
- **Frontend checks:** confirms `frontend/src/api/schema.d.ts` matches `backend/openapi.yaml`, then runs ESLint and the production build.

---

## ☁️ AWS Production Deployment (Paused)

The AWS EC2 instance is currently stopped, and the deployment job in
`.github/workflows/ci.yml` is commented out. GitHub Actions currently runs
the backend tests and frontend checks only; pushes to `main` do not deploy the
application automatically.

The production Docker configuration remains available for when the instance is
started and deployment is re-enabled.


## 🗺️ Roadmap

The core features are in place. The next work, tracked in [GitHub Issues](https://github.com/ThomasParratt/school-system/issues), is what's needed before real-world use, followed by new features for the school.

### 🔒 Before Real-World Use
- [ ] **Secure token storage:** move the JWT from localStorage to an HttpOnly, SameSite cookie to reduce the impact of XSS (#35).
- [ ] **HTTPS in production:** serve the production stack over TLS (#47).
- [ ] **Soft-delete users:** deleting a user currently cascades to their courses, sessions and enrolments. Mark them as deleted instead, so that data is kept (#46).

### 📅 Scheduling
- [x] **Travel-time checks:** block sessions an instructor can't reach in time from their previous one, using structured locations (#48).
- [x] **Printable room calendar:** a daily timetable with one column per room, for admins and instructors to print, with room double-booking blocked (#49).
- [x] **Availability:** instructors ask for time off, once or repeating, admins approve or reject it with a reason, and sessions can't be booked in approved time (#75).
- [ ] **Repeating sessions:** a weekly repeat option when adding a session, to add a course's lessons at once (#92).
- [ ] **Course length:** the number of 45-minute sessions a course runs for (#85).
- [ ] **Online lesson links:** a Teams link for each online lesson (#77).

### 🎓 Teaching Records
- [x] **Attendance:** mark each student present, absent or cancelled too late at each session (#80).
- [ ] **Grades and level:** record each student's grade and level at mid-term and at the end of a course (#81).
- [ ] **Progress report:** a printable page per student and course, with attendance, grades and level (#82).
- [ ] **Session comments:** one comment for students and one only instructors and admins see (#83).
- [ ] **Files and links:** attach uploaded files and links to a session (#84).

### ✨ Usability
- [ ] **Search-as-you-type pickers:** admin forms look up users and courses as you type instead of loading every record (#29).
- [x] **Filter the calendar from the dashboard boxes:** click instructors, students or courses to show only their sessions (#66).
- [x] **Instructor in session details:** a session's popup says who teaches it (#93).
- [x] **My Lessons by course:** a dropdown to choose which course's lessons are listed (#69).
- [ ] **Levels and grading:** written information on course levels and grading (#68).
- [x] **Keyboard access:** every control can be triggered with Enter (#45).
- [x] **Calendar and dashboard polish:** readable overlapping sessions, theme-matched calendar controls, a compact time grid, and fixes to the dashboard side boxes and My Lessons list (#51–#54).

### 🧪 Quality and Reach
- [ ] **End-to-end tests** in a real browser (#65).
- [ ] **Beyond Finland:** travel times and address lookups use Finland's Digitransit, so other countries need another routing API (#73).
- [ ] **Later:** a phone app (#87) and invoicing (#88).
