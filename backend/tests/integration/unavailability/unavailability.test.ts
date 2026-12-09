import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { prisma } from "../../../src/lib/prisma.js";
import { createCourse } from "../factories/courseFactory.js";
import { createLocation } from "../factories/locationFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { createUnavailability } from "../factories/unavailabilityFactory.js";
import { createUser } from "../factories/userFactory.js";
import { loginAsAdmin, loginAsStudent } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";
import { useFakeTravel } from "../helpers/travel.js";

async function loginAs(user: { email: string }): Promise<string> {
  const response = await request(app).post("/auth/login").send({ email: user.email, password: "password" });
  return response.body.data.token;
}

// December in Helsinki is UTC+2, so 10:00Z is 12:00 at the school.
const at = (time: string, day = "2099-12-07") => new Date(`${day}T${time}:00.000Z`);
const iso = (time: string, day?: string) => at(time, day).toISOString();

describe("unavailability", () => {
  useFakeTravel();

  let adminToken: string;
  let instructor: Awaited<ReturnType<typeof createUser>>;
  let instructorToken: string;
  let courseId: number;
  let north: number;

  beforeEach(async () => {
    adminToken = await loginAsAdmin();
    instructor = await createUser({ role: "instructor", firstName: "Sofia", secondName: "Laine" });
    instructorToken = await loginAs(instructor);
    courseId = (await createCourse({ instructorId: instructor.id, title: "Finnish Foundations" })).id;
    north = (await createLocation({ name: "North Site" })).id;
  });

  afterEach(async () => {
    await cleanupTestData();
  });

  const asInstructor = (token = instructorToken) => ({
    list: () => request(app).get("/users/me/unavailability").set("Authorization", `Bearer ${token}`),
    ask: (body: Record<string, unknown>) =>
      request(app).post("/users/me/unavailability").set("Authorization", `Bearer ${token}`).send(body),
    withdraw: (id: number) =>
      request(app).delete(`/users/me/unavailability/${id}`).set("Authorization", `Bearer ${token}`),
  });
  const decide = (id: number, body: Record<string, unknown>) =>
    request(app).patch(`/unavailability/${id}`).set("Authorization", `Bearer ${adminToken}`).send(body);

  describe("instructors asking", () => {
    it("makes a pending request", async () => {
      const response = await asInstructor().ask({ startsAt: iso("08:00"), endsAt: iso("12:00"), reason: "  Dentist  " });

      expect(response.status).toBe(201);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data).toMatchObject({
        instructorId: instructor.id,
        instructor: { id: instructor.id, firstName: "Sofia", secondName: "Laine" },
        startsAt: iso("08:00"),
        endsAt: iso("12:00"),
        reason: "Dentist",
        status: "pending",
      });
    });

    it("rejects an end that isn't after the start", async () => {
      const response = await asInstructor().ask({ startsAt: iso("12:00"), endsAt: iso("12:00") });

      expect(response.status).toBe(400);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("rejects a request without times", async () => {
      const response = await asInstructor().ask({ startsAt: iso("12:00") });

      expect(response.status).toBe(400);
    });

    it("isn't open to students or admins", async () => {
      const body = { startsAt: iso("08:00"), endsAt: iso("12:00") };
      expect((await asInstructor(await loginAsStudent()).ask(body)).status).toBe(403);
      expect((await asInstructor(adminToken).ask(body)).status).toBe(403);
    });

    it("lists only their own, by start time", async () => {
      const other = await createUser({ role: "instructor" });
      const later = await createUnavailability({ instructorId: instructor.id, startsAt: at("14:00"), endsAt: at("15:00") });
      const earlier = await createUnavailability({
        instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00"), status: "rejected",
      });
      await createUnavailability({ instructorId: other.id, startsAt: at("08:00"), endsAt: at("09:00") });

      const response = await asInstructor().list();

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data.map((u: { id: number }) => u.id)).toEqual([earlier.id, later.id]);
    });

    it("withdraws their own, but not someone else's", async () => {
      const other = await createUser({ role: "instructor" });
      const mine = await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00"), status: "approved" });
      const theirs = await createUnavailability({ instructorId: other.id, startsAt: at("08:00"), endsAt: at("09:00") });

      const withdrawn = await asInstructor().withdraw(mine.id);
      expect(withdrawn.status).toBe(200);
      expect(withdrawn).toSatisfyApiSpec();

      const refused = await asInstructor().withdraw(theirs.id);
      expect(refused.status).toBe(404);
      expect(refused).toSatisfyApiSpec();
      expect(refused.body.error.code).toBe("UNAVAILABILITY_NOT_FOUND");

      expect(await prisma.unavailability.count()).toBe(1);
    });
  });

  describe("admins deciding", () => {
    it("lists requests by start time, filtered", async () => {
      const marco = await createUser({ role: "instructor", firstName: "Marco", secondName: "Bennett" });
      const pending = await createUnavailability({ instructorId: instructor.id, startsAt: at("14:00"), endsAt: at("15:00") });
      const marcos = await createUnavailability({ instructorId: marco.id, startsAt: at("08:00"), endsAt: at("09:00") });
      const approved = await createUnavailability({
        instructorId: instructor.id, startsAt: at("08:00", "2099-12-08"), endsAt: at("09:00", "2099-12-08"), status: "approved",
      });
      const past = await createUnavailability({
        instructorId: instructor.id, startsAt: at("08:00", "2020-01-01"), endsAt: at("09:00", "2020-01-01"),
      });

      const get = (query: string) =>
        request(app).get(`/unavailability${query}`).set("Authorization", `Bearer ${adminToken}`);
      const ids = (response: request.Response) => response.body.data.map((u: { id: number }) => u.id);

      const all = await get("");
      expect(all.status).toBe(200);
      expect(all).toSatisfyApiSpec();
      expect(ids(all)).toEqual([past.id, marcos.id, pending.id, approved.id]);

      expect(ids(await get("?status=pending"))).toEqual([past.id, marcos.id, pending.id]);
      expect(ids(await get(`?instructorId=${marco.id}`))).toEqual([marcos.id]);
      expect(ids(await get(`?instructorId=${marco.id}&instructorId=${instructor.id}&status=approved`))).toEqual([approved.id]);
      const range = new URLSearchParams({ endsAfter: iso("00:00"), startsBefore: iso("00:00", "2099-12-08") });
      expect(ids(await get(`?${range}`)))
        .toEqual([marcos.id, pending.id]);
    });

    it("isn't open to instructors", async () => {
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00") });

      expect((await request(app).get("/unavailability").set("Authorization", `Bearer ${instructorToken}`)).status).toBe(403);
      const approve = await request(app)
        .patch(`/unavailability/${row.id}`)
        .set("Authorization", `Bearer ${instructorToken}`)
        .send({ status: "approved" });
      expect(approve.status).toBe(403);
    });

    it("approves and rejects", async () => {
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00") });

      const approved = await decide(row.id, { status: "approved" });
      expect(approved.status).toBe(200);
      expect(approved).toSatisfyApiSpec();
      expect(approved.body.data.status).toBe("approved");

      const rejected = await decide(row.id, { status: "rejected" });
      expect(rejected.body.data.status).toBe("rejected");
    });

    it("can't set a request back to pending", async () => {
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00") });

      const response = await decide(row.id, { status: "pending" });
      expect(response.status).toBe(400);
    });

    it("answers 404 for a request that doesn't exist", async () => {
      const response = await decide(999999, { status: "approved" });

      expect(response.status).toBe(404);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("UNAVAILABILITY_NOT_FOUND");
    });

    it("won't approve time the instructor already teaches in, unless told to", async () => {
      await createSession({ courseId, locationId: north, startsAt: at("08:00") });
      await createSession({ courseId, locationId: north, startsAt: at("09:00") });
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("07:00"), endsAt: at("12:00") });

      const refused = await decide(row.id, { status: "approved" });
      expect(refused.status).toBe(409);
      expect(refused).toSatisfyApiSpec();
      expect(refused.body.error).toEqual({
        code: "SESSIONS_DURING_UNAVAILABILITY",
        message: "Sofia Laine teaches Finnish Foundations from 10:00 to 10:45 on Mon 7 Dec and 1 more session in this time. " +
          "Move them first, or approve anyway.",
      });

      const forced = await decide(row.id, { status: "approved", ignoreConflicts: true });
      expect(forced.status).toBe(200);
      expect(forced.body.data.status).toBe("approved");
    });

    it("rejects time the instructor teaches in without asking", async () => {
      await createSession({ courseId, locationId: north, startsAt: at("08:00") });
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("07:00"), endsAt: at("12:00") });

      expect((await decide(row.id, { status: "rejected" })).status).toBe(200);
    });
  });

  describe("in the schedule check", () => {
    // 12:00–15:00 at the school.
    const block = (status: "pending" | "approved" | "rejected") =>
      createUnavailability({ instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"), status });
    const create = (body: Record<string, unknown>) =>
      request(app).post(`/courses/${courseId}/sessions`).set("Authorization", `Bearer ${adminToken}`).send(body);

    it("keeps new sessions out of approved time", async () => {
      await block("approved");

      const response = await create({ locationId: north, startsAt: iso("12:30") });

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error).toEqual({
        code: "INSTRUCTOR_UNAVAILABLE",
        message: "Sofia Laine is unavailable from 12:00 to 15:00 on Mon 7 Dec.",
      });
    });

    it("names both days of time that spans more than one", async () => {
      await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("07:00", "2099-12-09"), status: "approved",
      });

      const response = await create({ locationId: north, startsAt: iso("08:00", "2099-12-08") });

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe("Sofia Laine is unavailable from 12:00 on Mon 7 Dec to 09:00 on Wed 9 Dec.");
    });

    it("doesn't block time that is pending or rejected", async () => {
      await block("pending");
      await createUnavailability({ instructorId: instructor.id, startsAt: at("13:00"), endsAt: at("16:00"), status: "rejected" });

      expect((await create({ locationId: north, startsAt: iso("12:00") })).status).toBe(201);
      expect((await create({ locationId: north, startsAt: iso("14:00") })).status).toBe(201);
    });

    it("allows sessions that end as the time starts, or start as it ends", async () => {
      await block("approved");

      expect((await create({ locationId: north, startsAt: iso("09:15") })).status).toBe(201);
      expect((await create({ locationId: north, startsAt: iso("13:00") })).status).toBe(201);
    });

    it("ignores other instructors' time", async () => {
      const other = await createUser({ role: "instructor" });
      await createUnavailability({ instructorId: other.id, startsAt: at("10:00"), endsAt: at("13:00"), status: "approved" });

      expect((await create({ locationId: north, startsAt: iso("11:00") })).status).toBe(201);
    });

    it("stops an instructor moving a session into it, but lets an admin override", async () => {
      await block("approved");
      const session = await createSession({ courseId, locationId: north, startsAt: at("08:00") });
      const move = { startsAt: iso("11:00"), endsAt: iso("11:45"), ignoreConflicts: true };

      const byInstructor = await request(app)
        .patch(`/users/me/sessions/${session.id}`)
        .set("Authorization", `Bearer ${instructorToken}`)
        .send(move);
      expect(byInstructor.status).toBe(409);
      expect(byInstructor).toSatisfyApiSpec();
      expect(byInstructor.body.error.code).toBe("INSTRUCTOR_UNAVAILABLE");

      const byAdmin = await request(app)
        .patch(`/sessions/${session.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send(move);
      expect(byAdmin.status).toBe(200);
    });

    it("stops a course going to an instructor who is unavailable for its sessions", async () => {
      const marco = await createUser({ role: "instructor", firstName: "Marco", secondName: "Bennett" });
      await createUnavailability({ instructorId: marco.id, startsAt: at("10:00"), endsAt: at("13:00"), status: "approved" });
      await createSession({ courseId, locationId: north, startsAt: at("11:00") });

      const response = await request(app)
        .patch(`/courses/${courseId}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ instructorId: marco.id });

      expect(response.status).toBe(409);
      expect(response.body.error).toEqual({
        code: "INSTRUCTOR_UNAVAILABLE",
        message: "Marco Bennett is unavailable from 12:00 to 15:00 on Mon 7 Dec.",
      });
    });

    it("frees the time once the instructor withdraws it", async () => {
      const row = await block("approved");
      await asInstructor().withdraw(row.id);

      expect((await create({ locationId: north, startsAt: iso("11:00") })).status).toBe(201);
    });
  });
});
