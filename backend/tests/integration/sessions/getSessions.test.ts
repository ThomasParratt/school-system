import request from "supertest";
import app from "../../../src/app.js";
import { describe, it, expect, afterEach } from "vitest";
import { loginAsAdmin, loginAsStudent } from "../helpers/auth.js";
import { createCourse } from "../factories/courseFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { createUser } from "../factories/userFactory.js";
import { createEnrollment } from "../factories/enrollmentFactory.js";
import { cleanupTestData } from "../helpers/cleanup.js";

type Listed = { id: number; startsAt: string };

const at = (iso: string) => ({ startsAt: new Date(iso), endsAt: null });

// Encoded as a browser's URLSearchParams would: the validator rejects a raw ":" in a value.
const list = (query: string) => `/sessions?${new URLSearchParams(query)}`;

describe("GET /sessions", () => {
  afterEach(async () => {
    await cleanupTestData();
  });

  it("should return all sessions", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    await createSession({ courseId: course.id, ...at("2026-03-01T09:00:00Z") });
    await createSession({ courseId: course.id, ...at("2026-03-02T09:00:00Z") });

    const response = await request(app)
      .get("/sessions")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data).toHaveLength(2);
    expect(response.body.meta).toEqual({ total: 2, page: 1, limit: 25 });
  });

  it("should answer one page at a time, with the total across pages", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    for (const day of [1, 2, 3, 4, 5]) {
      await createSession({ courseId: course.id, ...at(`2026-03-0${day}T09:00:00Z`) });
    }

    const page2 = await request(app)
      .get(list("page=2&limit=2"))
      .set("Authorization", `Bearer ${token}`);

    expect(page2.status).toBe(200);
    expect(page2).toSatisfyApiSpec();
    expect(page2.body.data.map((s: Listed) => s.startsAt)).toEqual([
      "2026-03-03T09:00:00.000Z",
      "2026-03-04T09:00:00.000Z",
    ]);
    expect(page2.body.meta).toEqual({ total: 5, page: 2, limit: 2 });
  });

  it("should pick sessions starting from `from` up to, but not at, `to`", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    await createSession({ courseId: course.id, ...at("2026-03-01T23:59:59Z") });
    const first = await createSession({ courseId: course.id, ...at("2026-03-02T00:00:00Z") });
    const last = await createSession({ courseId: course.id, ...at("2026-03-08T23:59:59Z") });
    await createSession({ courseId: course.id, ...at("2026-03-09T00:00:00Z") });

    const response = await request(app)
      .get(list("from=2026-03-02T00:00:00Z&to=2026-03-09T00:00:00Z"))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([first.id, last.id]);
    expect(response.body.meta.total).toBe(2);
  });

  it("should take `from` or `to` alone", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    const early = await createSession({ courseId: course.id, ...at("2026-03-01T09:00:00Z") });
    const late = await createSession({ courseId: course.id, ...at("2026-04-01T09:00:00Z") });

    const fromOnly = await request(app)
      .get(list("from=2026-03-15T00:00:00Z"))
      .set("Authorization", `Bearer ${token}`);
    expect(fromOnly.body.data.map((s: Listed) => s.id)).toEqual([late.id]);

    const toOnly = await request(app)
      .get(list("to=2026-03-15T00:00:00Z"))
      .set("Authorization", `Bearer ${token}`);
    expect(toOnly.body.data.map((s: Listed) => s.id)).toEqual([early.id]);
  });

  it("should filter by course", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    const other = await createCourse();
    const mine = await createSession({ courseId: course.id, ...at("2026-03-01T09:00:00Z") });
    await createSession({ courseId: other.id, ...at("2026-03-01T09:00:00Z") });

    const response = await request(app)
      .get(list(`courseId=${course.id}`))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([mine.id]);
  });

  it("should filter by several courses", async () => {
    const token = await loginAsAdmin();
    const a = await createCourse();
    const b = await createCourse();
    const other = await createCourse();
    const inA = await createSession({ courseId: a.id, ...at("2026-03-01T09:00:00Z") });
    const inB = await createSession({ courseId: b.id, ...at("2026-03-02T09:00:00Z") });
    await createSession({ courseId: other.id, ...at("2026-03-03T09:00:00Z") });

    const response = await request(app)
      .get(list(`courseId=${a.id}&courseId=${b.id}`))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([inA.id, inB.id]);
  });

  it("should filter by instructor: the sessions of the courses they teach", async () => {
    const token = await loginAsAdmin();
    const instructor = await createUser({ role: "instructor" });
    const first = await createCourse({ instructorId: instructor.id });
    const second = await createCourse({ instructorId: instructor.id });
    const other = await createCourse();
    const inFirst = await createSession({ courseId: first.id, ...at("2026-03-01T09:00:00Z") });
    const inSecond = await createSession({ courseId: second.id, ...at("2026-03-02T09:00:00Z") });
    await createSession({ courseId: other.id, ...at("2026-03-03T09:00:00Z") });

    const response = await request(app)
      .get(list(`instructorId=${instructor.id}`))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([inFirst.id, inSecond.id]);
  });

  it("should filter by student: the sessions of the courses they're enrolled in", async () => {
    const token = await loginAsAdmin();
    const student = await createUser();
    const enrolled = await createCourse();
    const other = await createCourse();
    await createEnrollment({ userId: student.id, courseId: enrolled.id });
    const mine = await createSession({ courseId: enrolled.id, ...at("2026-03-01T09:00:00Z") });
    await createSession({ courseId: other.id, ...at("2026-03-02T09:00:00Z") });

    const response = await request(app)
      .get(list(`studentId=${student.id}`))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([mine.id]);
  });

  it("should list sessions matching every filter, and any ID within one, within the range and search", async () => {
    const token = await loginAsAdmin();
    const instructor = await createUser({ role: "instructor" });
    const first = await createUser();
    const second = await createUser();
    const a = await createCourse({ instructorId: instructor.id });
    const b = await createCourse({ instructorId: instructor.id });
    const otherInstructors = await createCourse();
    const noStudent = await createCourse({ instructorId: instructor.id });
    const notListed = await createCourse({ instructorId: instructor.id });
    await createEnrollment({ userId: second.id, courseId: a.id });
    await createEnrollment({ userId: first.id, courseId: b.id });
    await createEnrollment({ userId: first.id, courseId: otherInstructors.id });
    await createEnrollment({ userId: first.id, courseId: notListed.id });

    const inA = await createSession({ courseId: a.id, ...at("2026-03-01T09:00:00Z"), content: "Verbs" });
    const inB = await createSession({ courseId: b.id, ...at("2026-03-02T09:00:00Z"), content: "Verbs" });
    // Each fails one filter: the instructor, the students or the courses.
    await createSession({ courseId: otherInstructors.id, ...at("2026-03-03T09:00:00Z"), content: "Verbs" });
    await createSession({ courseId: noStudent.id, ...at("2026-03-04T09:00:00Z"), content: "Verbs" });
    await createSession({ courseId: notListed.id, ...at("2026-03-05T09:00:00Z"), content: "Verbs" });
    // Matches the filters, but not the search or the range.
    await createSession({ courseId: a.id, ...at("2026-03-06T09:00:00Z"), content: "Nouns" });
    await createSession({ courseId: a.id, ...at("2026-04-01T09:00:00Z"), content: "Verbs" });

    const courseIds = [a, b, otherInstructors, noStudent].map(c => `courseId=${c.id}`).join("&");
    const response = await request(app)
      .get(list(
        `${courseIds}&instructorId=${instructor.id}&studentId=${first.id}&studentId=${second.id}` +
        "&q=verbs&from=2026-03-01T00:00:00Z&to=2026-03-31T00:00:00Z"
      ))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([inA.id, inB.id]);
    expect(response.body.meta.total).toBe(2);
  });

  it("should search location, content and homework, ignoring case", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    const byLocation = await createSession({ courseId: course.id, ...at("2026-03-01T09:00:00Z"), location: "Library hall" });
    const byContent = await createSession({ courseId: course.id, ...at("2026-03-02T09:00:00Z"), content: "Visit the library" });
    const byHomework = await createSession({ courseId: course.id, ...at("2026-03-03T09:00:00Z"), homework: "Borrow a LIBRARY book" });
    await createSession({ courseId: course.id, ...at("2026-03-04T09:00:00Z") });

    const response = await request(app)
      .get(list("q=library"))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.map((s: Listed) => s.id)).toEqual([byLocation.id, byContent.id, byHomework.id]);
  });

  it.each([
    ["to before from", "from=2026-03-09T00:00:00Z&to=2026-03-02T00:00:00Z"],
    ["to equal to from", "from=2026-03-02T00:00:00Z&to=2026-03-02T00:00:00Z"],
    ["a date without a time", "from=2026-03-02"],
    ["a date that isn't one", "to=tomorrow"],
    ["courseId=0", "courseId=0"],
    ["a courseId that isn't a number", "courseId=1&courseId=two"],
    ["instructorId=0", "instructorId=0"],
    ["studentId=0", "studentId=0"],
    ["limit=101", "limit=101"],
    ["an empty q", "q="],
  ])("should reject %s", async (_label, query) => {
    const token = await loginAsAdmin();

    const response = await request(app)
      .get(list(query))
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(400);
    expect(response).toSatisfyApiSpec();
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("should reject unauthenticated request", async () => {
    const response = await request(app).get("/sessions");

    expect(response.status).toBe(401);
    expect(response).toSatisfyApiSpec();
  });

  it("should reject unauthorized role", async () => {
    const token = await loginAsStudent();

    const response = await request(app)
      .get("/sessions")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(response).toSatisfyApiSpec();
  });
});
