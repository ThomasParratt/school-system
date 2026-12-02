import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { prisma } from "../../../src/lib/prisma.js";
import { createCourse } from "../factories/courseFactory.js";
import { createLocation } from "../factories/locationFactory.js";
import { createRoom } from "../factories/roomFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { createUser } from "../factories/userFactory.js";
import { loginAsAdmin } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";

// December in Helsinki is UTC+2, so 10:00Z is 12:00 at the school.
const iso = (time: string) => `2026-12-07T${time}:00.000Z`;

describe("room booking", () => {
  let token: string;
  let course: number;
  let school: number;
  let elsewhere: number;
  let learn: number;
  let speak: number;

  beforeEach(async () => {
    token = await loginAsAdmin();
    course = (await createCourse({ title: "Finnish Foundations" })).id;
    // No coordinates, so no travel checks get in the way.
    school = (await createLocation({ name: "School", isSchool: true })).id;
    elsewhere = (await createLocation({ name: "Client office" })).id;
    learn = (await createRoom({ name: "LEARN 2" })).id;
    speak = (await createRoom({ name: "SPEAK 5" })).id;
  });

  afterEach(async () => {
    await cleanupTestData();
  });

  const create = (body: Record<string, unknown>, courseId = course) =>
    request(app).post(`/courses/${courseId}/sessions`).set("Authorization", `Bearer ${token}`).send(body);

  it("books a room for a session at the school", async () => {
    const response = await create({ locationId: school, roomId: learn, startsAt: iso("10:00") });

    expect(response.status).toBe(201);
    expect(response).toSatisfyApiSpec();
    expect(response.body.data).toMatchObject({ roomId: learn, room: "LEARN 2", location: "School" });
  });

  it("needs a room for a session at the school", async () => {
    const response = await create({ locationId: school, startsAt: iso("10:00") });

    expect(response.status).toBe(400);
    expect(response).toSatisfyApiSpec();
    expect(response.body.error.code).toBe("ROOM_REQUIRED");
  });

  it("needs a room for an online session taught from the school", async () => {
    const without = await create({ locationId: school, online: true, startsAt: iso("10:00") });
    expect(without.status).toBe(400);
    expect(without.body.error.code).toBe("ROOM_REQUIRED");

    const withRoom = await create({ locationId: school, online: true, roomId: learn, startsAt: iso("10:00") });
    expect(withRoom.status).toBe(201);
    expect(withRoom).toSatisfyApiSpec();
    expect(withRoom.body.data).toMatchObject({ room: "LEARN 2", location: "School", online: true });
  });

  it("doesn't book a room for an online session taught from somewhere else", async () => {
    const withRoom = await create({ locationId: elsewhere, online: true, roomId: learn, startsAt: iso("10:00") });
    expect(withRoom.status).toBe(400);
    expect(withRoom.body.error.code).toBe("ROOM_NOT_ALLOWED");

    const without = await create({ locationId: elsewhere, online: true, startsAt: iso("10:00") });
    expect(without.status).toBe(201);
    expect(without.body.data).toMatchObject({ roomId: null, online: true });
  });

  it("rejects a room for a session away from the school", async () => {
    const response = await create({ locationId: elsewhere, roomId: learn, startsAt: iso("10:00") });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("ROOM_NOT_ALLOWED");
  });

  it("rejects a room that doesn't exist", async () => {
    const response = await create({ locationId: school, roomId: 999999999, startsAt: iso("10:00") });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("ROOM_NOT_FOUND");
  });

  describe("double booking", () => {
    beforeEach(async () => {
      // LEARN 2, 12:00–12:45, another instructor's course.
      await createSession({ courseId: (await createCourse({ title: "German for Travel" })).id, locationId: school, roomId: learn, startsAt: new Date(iso("10:00")) });
    });

    it("rejects a room that is booked at that time, even for an admin overriding conflicts", async () => {
      const response = await create({ locationId: school, roomId: learn, startsAt: iso("10:30"), ignoreConflicts: true });

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error).toEqual({
        code: "ROOM_BOOKED",
        message: "LEARN 2 is booked for German for Travel from 12:00 to 12:45 on Mon 7 Dec.",
      });
    });

    it("rejects an online session in a booked room", async () => {
      const response = await create({ locationId: school, online: true, roomId: learn, startsAt: iso("10:15") });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("ROOM_BOOKED");
    });

    it("allows another room, or the same room straight afterwards", async () => {
      const otherRoom = await create({ locationId: school, roomId: speak, startsAt: iso("10:00") });
      expect(otherRoom.status).toBe(201);

      const afterwards = await create({ locationId: school, roomId: learn, startsAt: iso("10:45") });
      expect(afterwards.status).toBe(201);
    });

    it("rejects moving a session into a booked room", async () => {
      const mine = await createSession({ courseId: course, locationId: school, roomId: speak, startsAt: new Date(iso("10:00")) });

      const response = await request(app)
        .patch(`/sessions/${mine.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ roomId: learn });

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("ROOM_BOOKED");
    });

    it("rejects an instructor moving their session into a booked room", async () => {
      const instructor = await createUser({ role: "instructor" });
      const theirs = await createCourse({ instructorId: instructor.id });
      const session = await createSession({ courseId: theirs.id, locationId: school, roomId: speak, startsAt: new Date(iso("10:00")) });
      const login = await request(app).post("/auth/login").send({ email: instructor.email, password: "password" });

      const response = await request(app)
        .patch(`/users/me/sessions/${session.id}`)
        .set("Authorization", `Bearer ${login.body.data.token}`)
        .send({ roomId: learn });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("ROOM_BOOKED");
    });
  });

  describe("updates", () => {
    it("drops the room when a session moves away from the school", async () => {
      const session = await createSession({ courseId: course, locationId: school, roomId: learn, startsAt: new Date(iso("10:00")) });

      const response = await request(app)
        .patch(`/sessions/${session.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ locationId: elsewhere });

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ roomId: null, room: null });
    });

    it("lets a session saved before rooms existed be edited without one, until it moves", async () => {
      const legacy = await createSession({ courseId: course, locationId: school, startsAt: new Date(iso("10:00")) });

      const edited = await request(app)
        .patch(`/sessions/${legacy.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ homework: "Read chapter 2" });
      expect(edited.status).toBe(200);

      const moved = await request(app)
        .patch(`/sessions/${legacy.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ startsAt: iso("11:00"), endsAt: iso("11:45") });
      expect(moved.status).toBe(400);
      expect(moved.body.error.code).toBe("ROOM_REQUIRED");
    });
  });

  it("won't delete a room that sessions are booked into", async () => {
    await createSession({ courseId: course, locationId: school, roomId: learn, startsAt: new Date(iso("10:00")) });

    const response = await request(app).delete(`/rooms/${learn}`).set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(409);
    expect(response).toSatisfyApiSpec();
    expect(response.body.error.code).toBe("ROOM_IN_USE");
    expect(await prisma.room.count({ where: { id: learn } })).toBe(1);
  });
});
