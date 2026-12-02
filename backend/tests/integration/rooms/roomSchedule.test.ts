import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { createCourse } from "../factories/courseFactory.js";
import { createEnrollment } from "../factories/enrollmentFactory.js";
import { createLocation } from "../factories/locationFactory.js";
import { createRoom } from "../factories/roomFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { createUser } from "../factories/userFactory.js";
import { loginAsAdmin, loginAsInstructor, loginAsStudent } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";

type Listed = { id: number };

describe("GET /rooms/schedule", () => {
  let school: number;
  let online: number;
  let learn: number;
  let speak: number;

  beforeEach(async () => {
    school = (await createLocation({ name: "School", isSchool: true })).id;
    online = (await createLocation({ name: "Online", online: true })).id;
    speak = (await createRoom({ name: "SPEAK 5", sortOrder: 2 })).id;
    learn = (await createRoom({ name: "LEARN 2", sortOrder: 1 })).id;
  });

  afterEach(async () => {
    await cleanupTestData();
  });

  const schedule = async (date: string, token?: string) =>
    request(app).get(`/rooms/schedule?date=${date}`).set("Authorization", `Bearer ${token ?? await loginAsAdmin()}`);

  it("answers the rooms in order and the sessions starting that day in the school's time zone", async () => {
    const course = await createCourse();
    // Helsinki is UTC+2 in December: 00:30 on the 7th, and 00:30 on the 8th.
    const early = await createSession({ courseId: course.id, locationId: school, roomId: learn, startsAt: new Date("2026-12-06T22:30:00Z") });
    const noon = await createSession({ courseId: course.id, locationId: school, roomId: speak, startsAt: new Date("2026-12-07T10:00:00Z") });
    await createSession({ courseId: course.id, locationId: school, roomId: learn, startsAt: new Date("2026-12-07T22:30:00Z") });

    const response = await schedule("2026-12-07");

    expect(response.status).toBe(200);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data.date).toBe("2026-12-07");
    expect(response.body.data.rooms.map((r: { name: string }) => r.name)).toEqual(["LEARN 2", "SPEAK 5"]);
    expect(response.body.data.sessions.map((s: Listed) => s.id)).toEqual([early.id, noon.id]);
  });

  it("names the course, instructor and, for a one-to-one course, the student", async () => {
    const instructor = await createUser({ role: "instructor", firstName: "Sofia", secondName: "Laine" });
    const student = await createUser({ firstName: "Emma", secondName: "Berg" });
    const oneToOne = await createCourse({ instructorId: instructor.id, title: "Finnish 1:1", language: "Finnish" });
    await createEnrollment({ courseId: oneToOne.id, userId: student.id });
    const group = await createCourse({ instructorId: instructor.id, title: "Finnish group" });
    await createEnrollment({ courseId: group.id, userId: student.id });
    await createEnrollment({ courseId: group.id, userId: (await createUser()).id });

    await createSession({ courseId: oneToOne.id, locationId: online, roomId: learn, startsAt: new Date("2026-12-07T08:00:00Z") });
    await createSession({ courseId: group.id, locationId: school, roomId: speak, startsAt: new Date("2026-12-07T08:00:00Z") });

    const response = await schedule("2026-12-07");

    expect(response.body.data.sessions).toEqual([
      expect.objectContaining({ roomId: learn, course: "Finnish 1:1", language: "Finnish", instructor: "Sofia Laine", student: "Emma Berg", online: true }),
      expect.objectContaining({ roomId: speak, course: "Finnish group", instructor: "Sofia Laine", student: null, online: false }),
    ]);
  });

  it("lists the day's school sessions that have no room yet, but not sessions elsewhere", async () => {
    const course = await createCourse();
    const elsewhere = await createLocation({ name: "Client office" });
    const legacy = await createSession({ courseId: course.id, locationId: school, startsAt: new Date("2026-12-07T08:00:00Z") });
    const legacyOnline = await createSession({ courseId: course.id, locationId: online, startsAt: new Date("2026-12-07T09:00:00Z") });
    await createSession({ courseId: course.id, locationId: elsewhere.id, startsAt: new Date("2026-12-07T10:00:00Z") });

    const response = await schedule("2026-12-07");

    expect(response.body.data.sessions).toEqual([]);
    expect(response.body.data.unassigned.map((s: Listed) => s.id)).toEqual([legacy.id, legacyOnline.id]);
  });

  it("is for admins and instructors, not students", async () => {
    expect((await schedule("2026-12-07", await loginAsInstructor())).status).toBe(200);
    expect((await schedule("2026-12-07", await loginAsStudent())).status).toBe(403);
  });

  it.each(["2026-02-30", "tomorrow", "2026-12-07T00:00:00Z"])("rejects the date %s", async (date) => {
    const response = await schedule(date);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });
});
