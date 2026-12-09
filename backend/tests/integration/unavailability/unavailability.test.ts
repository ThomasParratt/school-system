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

      const rejected = await decide(row.id, { status: "rejected", reason: "  Exams week  " });
      expect(rejected.body.data).toMatchObject({ status: "rejected", rejectionReason: "Exams week", rejectionAcknowledged: false });

      const reapproved = await decide(row.id, { status: "approved" });
      expect(reapproved.body.data).toMatchObject({ status: "approved", rejectionReason: null });
    });

    it("needs a reason to reject", async () => {
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00") });

      for (const body of [{ status: "rejected" }, { status: "rejected", reason: "   " }]) {
        const response = await decide(row.id, body);
        expect(response.status).toBe(400);
        expect(response).toSatisfyApiSpec();
        expect(response.body.error.code).toBe("REASON_REQUIRED");
      }
    });

    it("counts pending requests still to come", async () => {
      await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00") });
      await createUnavailability({ instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("11:00"), status: "approved" });
      await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00", "2020-01-01"), endsAt: at("09:00", "2020-01-01") });
      // Started in the past, but repeats for ever.
      await createUnavailability({
        instructorId: instructor.id, startsAt: at("08:00", "2020-01-06"), endsAt: at("09:00", "2020-01-06"), repeat: "weekly",
      });
      // Repeated, but stopped in the past.
      await createUnavailability({
        instructorId: instructor.id, startsAt: at("08:00", "2020-01-06"), endsAt: at("09:00", "2020-01-06"),
        repeat: "daily", repeatUntil: "2020-02-01",
      });

      const response = await request(app).get("/unavailability/pending-count").set("Authorization", `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data).toEqual({ count: 2 });
    });

    it("finds sessions in later occurrences of time that repeats", async () => {
      // A Monday three weeks after the first.
      await createSession({ courseId, locationId: north, startsAt: at("10:30", "2099-12-28") });
      const row = await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"), repeat: "weekly",
      });

      const refused = await decide(row.id, { status: "approved" });
      expect(refused.status).toBe(409);
      expect(refused.body.error.message).toBe(
        "Sofia Laine teaches Finnish Foundations from 12:30 to 13:15 on Mon 28 Dec. Move them first, or approve anyway.",
      );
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

      expect((await decide(row.id, { status: "rejected", reason: "Your classes need you" })).status).toBe(200);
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

  describe("what can be asked for", () => {
    it("rejects time in the past", async () => {
      const response = await asInstructor().ask({ startsAt: iso("08:00", "2020-01-01"), endsAt: iso("09:00", "2020-01-01") });

      expect(response.status).toBe(400);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("UNAVAILABILITY_IN_PAST");
    });

    it("makes time that repeats weekly until a date, or daily for ever", async () => {
      const weekly = await asInstructor().ask({ startsAt: iso("12:00"), endsAt: iso("15:00"), repeat: "weekly", repeatUntil: "2100-03-01" });
      expect(weekly.status).toBe(201);
      expect(weekly).toSatisfyApiSpec();
      expect(weekly.body.data).toMatchObject({ repeat: "weekly", repeatUntil: "2100-03-01", skippedStarts: [] });

      const daily = await asInstructor().ask({ startsAt: iso("06:00"), endsAt: iso("07:00"), repeat: "daily" });
      expect(daily.status).toBe(201);
      expect(daily.body.data).toMatchObject({ repeat: "daily", repeatUntil: null });
    });

    it("rejects an end date for time that doesn't repeat, or before the first day", async () => {
      const once = await asInstructor().ask({ startsAt: iso("12:00"), endsAt: iso("15:00"), repeatUntil: "2100-03-01" });
      expect(once.status).toBe(400);

      const early = await asInstructor().ask({ startsAt: iso("12:00"), endsAt: iso("15:00"), repeat: "weekly", repeatUntil: "2099-12-06" });
      expect(early.status).toBe(400);
      expect(early.body.error.message).toBe("repeatUntil can't be before the first day");
    });

    it("rejects time longer than how often it repeats", async () => {
      const response = await asInstructor().ask({
        startsAt: iso("12:00"), endsAt: iso("12:01", "2099-12-08"), repeat: "daily",
      });

      expect(response.status).toBe(400);
      expect(response.body.error.message).toBe("Time that repeats daily can't be longer than a day");
    });
  });

  describe("time that repeats, in the schedule check", () => {
    const create = (body: Record<string, unknown>) =>
      request(app).post(`/courses/${courseId}/sessions`).set("Authorization", `Bearer ${adminToken}`).send(body);

    it("blocks each week until the last day, and not after", async () => {
      // Mondays 12:00–15:00 at the school, up to and including Mon 21 Dec.
      await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"),
        status: "approved", repeat: "weekly", repeatUntil: "2099-12-21",
      });

      const onLastDay = await create({ locationId: north, startsAt: iso("11:00", "2099-12-21") });
      expect(onLastDay.status).toBe(409);
      expect(onLastDay.body.error.message).toBe("Sofia Laine is unavailable from 12:00 to 15:00 on Mon 21 Dec.");

      expect((await create({ locationId: north, startsAt: iso("11:00", "2099-12-28") })).status).toBe(201);
      // A Tuesday.
      expect((await create({ locationId: north, startsAt: iso("11:00", "2099-12-15") })).status).toBe(201);
    });

    it("keeps to the school's time of day across a daylight saving change", async () => {
      // Monday 23 Mar is UTC+2, Monday 30 Mar UTC+3: 10:00 at the school is 08:00Z, then 07:00Z.
      await createUnavailability({
        instructorId: instructor.id, startsAt: at("08:00", "2099-03-23"), endsAt: at("09:00", "2099-03-23"),
        status: "approved", repeat: "weekly",
      });

      expect((await create({ locationId: north, startsAt: iso("07:00", "2099-03-30") })).status).toBe(409);
      expect((await create({ locationId: north, startsAt: iso("08:00", "2099-03-30") })).status).toBe(201);
    });

    it("doesn't block an occurrence that was unblocked", async () => {
      await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"),
        status: "approved", repeat: "daily", skippedStarts: [at("10:00", "2099-12-08")],
      });

      expect((await create({ locationId: north, startsAt: iso("11:00", "2099-12-08") })).status).toBe(201);
      expect((await create({ locationId: north, startsAt: iso("11:00", "2099-12-09") })).status).toBe(409);
    });

    it("is listed for a range only when an occurrence falls in it", async () => {
      const row = await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"), repeat: "weekly", repeatUntil: "2099-12-21",
      });
      const listed = async (from: string, to: string) => {
        const query = new URLSearchParams({ endsAfter: iso("00:00", from), startsBefore: iso("00:00", to) });
        const response = await request(app).get(`/unavailability?${query}`).set("Authorization", `Bearer ${adminToken}`);
        return response.body.data.map((u: { id: number }) => u.id);
      };

      expect(await listed("2099-12-14", "2099-12-15")).toEqual([row.id]);
      expect(await listed("2099-12-15", "2099-12-21")).toEqual([]);
      expect(await listed("2099-12-22", "2099-12-31")).toEqual([]);
    });

    it("lists time that repeats for ever when asked for what hasn't ended", async () => {
      const forEver = await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"), repeat: "weekly",
      });
      const ended = await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00", "2020-01-06"), endsAt: at("13:00", "2020-01-06"),
        repeat: "daily", repeatUntil: "2020-02-01",
      });

      const response = await request(app)
        .get(`/unavailability?${new URLSearchParams({ endsAfter: new Date().toISOString() })}`)
        .set("Authorization", `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      const ids = response.body.data.map((u: { id: number }) => u.id);
      expect(ids).toContain(forEver.id);
      expect(ids).not.toContain(ended.id);
    });
  });

  describe("unblocking", () => {
    const unblock = (id: number, body: Record<string, unknown>, token = instructorToken) =>
      request(app).post(`/users/me/unavailability/${id}/unblock`).set("Authorization", `Bearer ${token}`).send(body);
    const weekly = () => createUnavailability({
      instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"), status: "approved", repeat: "weekly",
    });

    it("frees one occurrence", async () => {
      const row = await weekly();

      const response = await unblock(row.id, { occurrence: iso("10:00", "2099-12-14"), scope: "occurrence" });

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data.skippedStarts).toEqual([iso("10:00", "2099-12-14")]);
      expect(response.body.data.status).toBe("approved");
    });

    it("frees an occurrence and those after it", async () => {
      const row = await weekly();

      const response = await unblock(row.id, { occurrence: iso("10:00", "2099-12-21"), scope: "following" });

      expect(response.status).toBe(200);
      expect(response.body.data.repeatUntil).toBe("2099-12-20");
    });

    it("removes the block when nothing of it is left", async () => {
      const row = await weekly();
      const once = await createUnavailability({ instructorId: instructor.id, startsAt: at("10:00", "2099-12-08"), endsAt: at("11:00", "2099-12-08") });

      const all = await unblock(row.id, { occurrence: iso("10:00"), scope: "following" });
      expect(all.status).toBe(200);
      expect(all).toSatisfyApiSpec();
      expect(all.body.data).toBeNull();

      expect((await unblock(once.id, { occurrence: iso("10:00", "2099-12-08"), scope: "occurrence" })).body.data).toBeNull();
      expect(await prisma.unavailability.count()).toBe(0);
    });

    it("removes a block whose last occurrence is unblocked", async () => {
      const row = await createUnavailability({
        instructorId: instructor.id, startsAt: at("10:00"), endsAt: at("13:00"), repeat: "daily", repeatUntil: "2099-12-08",
        skippedStarts: [at("10:00")],
      });

      const response = await unblock(row.id, { occurrence: iso("10:00", "2099-12-08"), scope: "occurrence" });

      expect(response.body.data).toBeNull();
    });

    it("rejects a time that isn't an occurrence", async () => {
      const row = await weekly();

      const response = await unblock(row.id, { occurrence: iso("10:00", "2099-12-15"), scope: "occurrence" });

      expect(response.status).toBe(400);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("NOT_AN_OCCURRENCE");
    });

    it("only unblocks the instructor's own time", async () => {
      const row = await weekly();
      const other = await createUser({ role: "instructor" });

      const response = await unblock(row.id, { occurrence: iso("10:00"), scope: "occurrence" }, await loginAs(other));

      expect(response.status).toBe(404);
    });
  });

  describe("rejection notice", () => {
    it("shows the reason until the instructor acknowledges it", async () => {
      const row = await createUnavailability({ instructorId: instructor.id, startsAt: at("08:00"), endsAt: at("09:00") });
      await decide(row.id, { status: "rejected", reason: "Exams week" });

      const listed = await asInstructor().list();
      expect(listed.body.data[0]).toMatchObject({ status: "rejected", rejectionReason: "Exams week", rejectionAcknowledged: false });

      const acknowledged = await request(app)
        .post(`/users/me/unavailability/${row.id}/acknowledge`)
        .set("Authorization", `Bearer ${instructorToken}`);
      expect(acknowledged.status).toBe(200);
      expect(acknowledged).toSatisfyApiSpec();
      expect(acknowledged.body.data.rejectionAcknowledged).toBe(true);
    });
  });
});
