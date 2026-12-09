import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { createCourse } from "../factories/courseFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { createUser } from "../factories/userFactory.js";
import { createLocation } from "../factories/locationFactory.js";
import { createRoom } from "../factories/roomFactory.js";
import { createUnavailability } from "../factories/unavailabilityFactory.js";
import { loginAsAdmin } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";

// Without an explicit order Postgres answers in storage order, and an updated row
// moves to the end, so these edit a row before checking the list.
describe("list order", () => {
  afterEach(async () => {
    await cleanupTestData();
  });

  it("lists users by surname then first name, also after one is edited", async () => {
    const token = await loginAsAdmin();
    const carter = await createUser({ firstName: "Liam", secondName: "Carter" });
    const anderson = await createUser({ firstName: "Oliver", secondName: "Anderson" });
    const bergEmma = await createUser({ firstName: "Emma", secondName: "Berg" });
    const bergAlex = await createUser({ firstName: "Alex", secondName: "Berg" });

    const edited = await request(app)
      .patch(`/users/${anderson.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ comments: "edited" });
    expect(edited.status).toBe(200);

    const response = await request(app).get("/users").set("Authorization", `Bearer ${token}`);
    const ids = [anderson.id, bergAlex.id, bergEmma.id, carter.id];
    const listed = response.body.data.map((u: { id: number }) => u.id).filter((id: number) => ids.includes(id));
    expect(listed).toEqual(ids);
  });

  it("pages through users in that order, with no row missed or repeated", async () => {
    const token = await loginAsAdmin();
    // Same names, so only the id tiebreaker keeps the pages apart.
    for (let i = 0; i < 5; i++) await createUser({ firstName: "Same", secondName: "Name" });

    const all = await request(app).get("/users?role=student").set("Authorization", `Bearer ${token}`);
    const pages: number[] = [];
    for (const page of [1, 2, 3]) {
      const response = await request(app)
        .get(`/users?role=student&limit=2&page=${page}`)
        .set("Authorization", `Bearer ${token}`);
      pages.push(...response.body.data.map((u: { id: number }) => u.id));
    }
    expect(pages).toEqual(all.body.data.map((u: { id: number }) => u.id));
    expect(pages).toHaveLength(5);
  });

  it("lists courses by title, also after one is edited", async () => {
    const token = await loginAsAdmin();
    const finnish = await createCourse({ title: "Finnish A1" });
    const english = await createCourse({ title: "English B2" });

    const edited = await request(app)
      .patch(`/courses/${english.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ material: "edited" });
    expect(edited.status).toBe(200);

    const response = await request(app).get("/courses").set("Authorization", `Bearer ${token}`);
    const ids = [english.id, finnish.id];
    const listed = response.body.data.map((c: { id: number }) => c.id).filter((id: number) => ids.includes(id));
    expect(listed).toEqual(ids);
  });

  it("pages through courses in that order, with no row missed or repeated", async () => {
    const token = await loginAsAdmin();
    // Same titles, so only the id tiebreaker keeps the pages apart.
    for (let i = 0; i < 5; i++) await createCourse({ title: "Same Title" });

    const all = await request(app).get("/courses").set("Authorization", `Bearer ${token}`);
    const pages: number[] = [];
    for (const page of [1, 2, 3]) {
      const response = await request(app)
        .get(`/courses?limit=2&page=${page}`)
        .set("Authorization", `Bearer ${token}`);
      pages.push(...response.body.data.map((c: { id: number }) => c.id));
    }
    expect(pages).toEqual(all.body.data.map((c: { id: number }) => c.id));
    expect(pages).toHaveLength(5);
  });

  it("pages through sessions in that order, with no row missed or repeated", async () => {
    const token = await loginAsAdmin();
    // Same start times (one per course), so only the id tiebreaker keeps the pages apart.
    for (let i = 0; i < 5; i++) {
      const course = await createCourse();
      await createSession({ courseId: course.id, startsAt: new Date("2026-03-01T09:00:00Z"), endsAt: null });
    }

    const all = await request(app).get("/sessions").set("Authorization", `Bearer ${token}`);
    const pages: number[] = [];
    for (const page of [1, 2, 3]) {
      const response = await request(app)
        .get(`/sessions?limit=2&page=${page}`)
        .set("Authorization", `Bearer ${token}`);
      pages.push(...response.body.data.map((s: { id: number }) => s.id));
    }
    expect(pages).toEqual(all.body.data.map((s: { id: number }) => s.id));
    expect(pages).toHaveLength(5);
  });

  it("lists sessions by start time, also after one is edited", async () => {
    const token = await loginAsAdmin();
    const course = await createCourse();
    const later = await createSession({ courseId: course.id, startsAt: new Date("2026-03-02T09:00:00Z"), endsAt: null });
    const earlier = await createSession({ courseId: course.id, startsAt: new Date("2026-03-01T09:00:00Z"), endsAt: null });

    const edited = await request(app)
      .patch(`/sessions/${earlier.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "edited" });
    expect(edited.status).toBe(200);

    for (const path of ["/sessions", `/courses/${course.id}/sessions`]) {
      const response = await request(app).get(path).set("Authorization", `Bearer ${token}`);
      const listed = response.body.data.map((s: { id: number }) => s.id);
      expect(listed).toEqual([earlier.id, later.id]);
    }
  });

  it("lists locations by name, also after one is edited", async () => {
    const token = await loginAsAdmin();
    const north = await createLocation({ name: "North Site" });
    const campus = await createLocation({ name: "Main Campus" });

    const edited = await request(app)
      .patch(`/locations/${campus.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "Campus" });
    expect(edited.status).toBe(200);

    const response = await request(app).get("/locations").set("Authorization", `Bearer ${token}`);
    expect(response.body.data.map((l: { id: number }) => l.id)).toEqual([campus.id, north.id]);
  });

  it("lists rooms by sort order then name, also after one is edited", async () => {
    const token = await loginAsAdmin();
    const write = await createRoom({ name: "WRITE 2", sortOrder: 2 });
    const speak = await createRoom({ name: "SPEAK 5", sortOrder: 1 });
    const learn = await createRoom({ name: "LEARN 2", sortOrder: 1 });

    const edited = await request(app)
      .patch(`/rooms/${speak.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ name: "SPEAK 5" });
    expect(edited.status).toBe(200);

    const response = await request(app).get("/rooms").set("Authorization", `Bearer ${token}`);
    expect(response.body.data.map((r: { id: number }) => r.id)).toEqual([learn.id, speak.id, write.id]);
  });

  it("lists unavailability by start time, also after one is decided", async () => {
    const token = await loginAsAdmin();
    const instructor = await createUser({ role: "instructor" });
    const time = (hour: number) => new Date(`2099-12-07T${String(hour).padStart(2, "0")}:00:00.000Z`);
    const late = await createUnavailability({ instructorId: instructor.id, startsAt: time(14), endsAt: time(15) });
    const early = await createUnavailability({ instructorId: instructor.id, startsAt: time(8), endsAt: time(9) });

    const decided = await request(app)
      .patch(`/unavailability/${early.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ status: "rejected", reason: "Short-staffed" });
    expect(decided.status).toBe(200);

    const response = await request(app).get("/unavailability").set("Authorization", `Bearer ${token}`);
    expect(response.body.data.map((u: { id: number }) => u.id)).toEqual([early.id, late.id]);
  });
});
