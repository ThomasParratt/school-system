import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../../src/app.js";
import { prisma } from "../../../src/lib/prisma.js";
import { createUser } from "../factories/userFactory.js";
import { createCourse } from "../factories/courseFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { createEnrollment } from "../factories/enrollmentFactory.js";
import { loginAsAdmin, loginAsStudent } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";

async function loginAs(user: { email: string }) {
  const response = await request(app).post("/auth/login").send({ email: user.email, password: "password" });
  return response.body.data.token as string;
}

describe("session attendance", () => {
  let instructor: Awaited<ReturnType<typeof createUser>>;
  let anna: Awaited<ReturnType<typeof createUser>>;
  let bo: Awaited<ReturnType<typeof createUser>>;
  let outsider: Awaited<ReturnType<typeof createUser>>;
  let sessionId: number;

  beforeEach(async () => {
    instructor = await createUser({ role: "instructor" });
    const course = await createCourse({ instructorId: instructor.id });
    // Created out of name order, to check the register is sorted.
    bo = await createUser({ firstName: "Bo", secondName: "Berg" });
    anna = await createUser({ firstName: "Anna", secondName: "Aalto" });
    outsider = await createUser({ firstName: "Otto", secondName: "Outsider" });
    await createEnrollment({ userId: bo.id, courseId: course.id });
    await createEnrollment({ userId: anna.id, courseId: course.id });
    sessionId = (await createSession({ courseId: course.id })).id;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanupTestData();
  });

  describe("as admin", () => {
    it("lists every enrolled student by name, unmarked at first", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .get(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body.data).toEqual([
        { student: { id: anna.id, firstName: "Anna", secondName: "Aalto" }, status: null },
        { student: { id: bo.id, firstName: "Bo", secondName: "Berg" }, status: null },
      ]);
      expect(response).toSatisfyApiSpec();
    });

    it("marks students, changes a mark, and leaves students not listed as they are", async () => {
      const token = await loginAsAdmin();

      const first = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "present" }, { studentId: bo.id, status: "absent" }] });
      expect(first.status).toBe(200);
      expect(first).toSatisfyApiSpec();

      const second = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: bo.id, status: "cancelled_too_late" }] });

      expect(second.status).toBe(200);
      expect(second.body.data.map((e: { status: string | null }) => e.status)).toEqual(["present", "cancelled_too_late"]);
      expect(second).toSatisfyApiSpec();
    });

    it("removes a mark given a null status", async () => {
      const token = await loginAsAdmin();
      await prisma.attendance.create({ data: { sessionId, userId: anna.id, status: "present" } });

      const response = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: null }] });

      expect(response.status).toBe(200);
      expect(response.body.data[0].status).toBeNull();
      expect(await prisma.attendance.count()).toBe(0);
    });

    it("rejects a student not enrolled in the session's course, and saves nothing", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "present" }, { studentId: outsider.id, status: "present" }] });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("STUDENT_NOT_ENROLLED");
      expect(response).toSatisfyApiSpec();
      expect(await prisma.attendance.count()).toBe(0);
    });

    it("rejects a student listed twice", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "present" }, { studentId: anna.id, status: "absent" }] });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("DUPLICATE_STUDENT");
    });

    it("rejects a status that isn't one of the options", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "late" }] });

      expect(response.status).toBe(400);
      expect(response).toSatisfyApiSpec();
    });

    it("rejects an empty list of records", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [] });

      expect(response.status).toBe(400);
    });

    it("answers 404 for a session that doesn't exist", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .get(`/sessions/${sessionId + 1000}/attendance`)
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("SESSION_NOT_FOUND");
      expect(response).toSatisfyApiSpec();
    });

    it("keeps the marks when a student is unenrolled, but stops listing them", async () => {
      const token = await loginAsAdmin();
      await prisma.attendance.create({ data: { sessionId, userId: bo.id, status: "absent" } });
      await prisma.enrollment.deleteMany({ where: { userId: bo.id } });

      const response = await request(app)
        .get(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`);

      expect(response.body.data.map((e: { student: { id: number } }) => e.student.id)).toEqual([anna.id]);
      expect(await prisma.attendance.count()).toBe(1);
    });

    it("deletes a session's marks with the session", async () => {
      await prisma.attendance.create({ data: { sessionId, userId: anna.id, status: "present" } });

      await prisma.classSession.delete({ where: { id: sessionId } });

      expect(await prisma.attendance.count()).toBe(0);
    });

    it("does not leak database errors", async () => {
      const token = await loginAsAdmin();
      vi.spyOn(prisma.classSession, "findFirst").mockRejectedValueOnce(new Error("Invalid `prisma` invocation"));
      vi.spyOn(console, "error").mockImplementation(() => {});

      const response = await request(app)
        .patch(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "present" }] });

      expect(response.status).toBe(500);
      expect(response.body.error).toEqual({ message: expect.any(String), code: "UPDATE_ATTENDANCE_ERROR" });
      expect(response).toSatisfyApiSpec();
    });
  });

  describe("as instructor", () => {
    it("reads and marks the register of a session they teach", async () => {
      const token = await loginAs(instructor);

      const marked = await request(app)
        .patch(`/users/me/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "present" }] });
      expect(marked.status).toBe(200);
      expect(marked).toSatisfyApiSpec();

      const response = await request(app)
        .get(`/users/me/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body.data.map((e: { status: string | null }) => e.status)).toEqual(["present", null]);
      expect(response).toSatisfyApiSpec();
    });

    it("can't see or mark another instructor's session", async () => {
      const other = await createUser({ role: "instructor" });
      const token = await loginAs(other);

      const read = await request(app)
        .get(`/users/me/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`);
      const write = await request(app)
        .patch(`/users/me/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`)
        .send({ records: [{ studentId: anna.id, status: "present" }] });

      expect(read.status).toBe(404);
      expect(write.status).toBe(404);
      expect(write.body.error.code).toBe("SESSION_NOT_FOUND");
      expect(await prisma.attendance.count()).toBe(0);
    });

    it("can't use the admin endpoint", async () => {
      const token = await loginAs(instructor);

      const response = await request(app)
        .get(`/sessions/${sessionId}/attendance`)
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toBe(403);
    });
  });

  it("is closed to students", async () => {
    const token = await loginAsStudent();

    const response = await request(app)
      .get(`/users/me/sessions/${sessionId}/attendance`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(403);
  });
});
