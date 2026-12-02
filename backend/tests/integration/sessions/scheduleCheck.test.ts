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
import { useFakeTravel } from "../helpers/travel.js";

const CAMPUS = { latitude: 60.17, longitude: 24.94 };
const NORTH = { latitude: 60.2, longitude: 24.95 };

async function loginAs(user: { email: string }): Promise<string> {
  const response = await request(app).post("/auth/login").send({ email: user.email, password: "password" });
  return response.body.data.token;
}

// December in Helsinki is UTC+2, so 10:00Z is 12:00 at the school.
const iso = (time: string, day = "2026-12-07") => `${day}T${time}:00.000Z`;

describe("schedule check on session create and update", () => {
  const travel = useFakeTravel();
  travel.setMinutes(CAMPUS, NORTH, 35);

  let adminToken: string;
  let instructor: Awaited<ReturnType<typeof createUser>>;
  let courseA: number;
  let courseB: number;
  let campus: number;
  let north: number;
  /** For sessions at the school (campus), which need a room. */
  let room: number;

  beforeEach(async () => {
    adminToken = await loginAsAdmin();
    instructor = await createUser({ role: "instructor", firstName: "Sofia", secondName: "Laine" });
    courseA = (await createCourse({ instructorId: instructor.id, title: "Finnish Foundations" })).id;
    courseB = (await createCourse({ instructorId: instructor.id, title: "Swedish Conversation" })).id;
    campus = (await createLocation({ name: "Main Campus", isSchool: true, ...CAMPUS })).id;
    north = (await createLocation({ name: "North Site", ...NORTH })).id;
    room = (await createRoom()).id;

    // 12:00–12:45 at the school.
    await createSession({ courseId: courseA, locationId: campus, startsAt: new Date(iso("10:00")), endsAt: new Date(iso("10:45")) });
  });

  afterEach(async () => {
    await cleanupTestData();
  });

  const create = (courseId: number, body: Record<string, unknown>) =>
    request(app).post(`/courses/${courseId}/sessions`).set("Authorization", `Bearer ${adminToken}`).send(body);

  it("rejects a session there isn't time to travel to", async () => {
    const response = await create(courseB, { locationId: north, startsAt: iso("11:00") });

    expect(response.status).toBe(409);
    expect(response).toSatisfyApiSpec();
    expect(response.body.error.code).toBe("INSUFFICIENT_TRAVEL_TIME");
    expect(response.body.error.message).toBe(
      "Not enough time to travel from Main Campus to North Site: needs 45 min (35 min travel + 10 min buffer), gap is 15 min. " +
      "Finnish Foundations ends at 12:45 and Swedish Conversation starts at 13:00 on Mon 7 Dec.",
    );
  });

  it("allows a session with time to travel and 10 minutes to spare", async () => {
    const response = await create(courseB, { locationId: north, startsAt: iso("11:30") });

    expect(response.status).toBe(201);
    expect(response).toSatisfyApiSpec();
    expect(response.body.warnings).toBeUndefined();
  });

  it("rejects a session with time to travel but less than the 10-minute buffer", async () => {
    const response = await create(courseB, { locationId: north, startsAt: iso("11:25") });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain("needs 45 min (35 min travel + 10 min buffer), gap is 40 min");
  });

  it("checks the trip on to the next session too", async () => {
    // Ends 11:50 at North Site; the school session starts at 12:00.
    const response = await create(courseB, { locationId: north, startsAt: iso("09:05"), endsAt: iso("09:50") });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain(
      "from North Site to Main Campus: needs 45 min (35 min travel + 10 min buffer), gap is 10 min",
    );
  });

  it("needs no travel between sessions at the same place", async () => {
    const response = await create(courseB, { locationId: campus, roomId: room, startsAt: iso("10:45") });

    expect(response.status).toBe(201);
    expect(travel.routeCalls).toBe(0);
  });

  it("rejects an overlapping session", async () => {
    const response = await create(courseB, { locationId: campus, roomId: room, startsAt: iso("10:30") });

    expect(response.status).toBe(409);
    expect(response).toSatisfyApiSpec();
    expect(response.body.error).toEqual({
      code: "INSTRUCTOR_DOUBLE_BOOKED",
      message: "Sofia Laine already teaches Finnish Foundations from 12:00 to 12:45 on Mon 7 Dec.",
    });
  });

  it("needs no buffer between sessions at the same place", async () => {
    const response = await create(courseB, { locationId: campus, roomId: room, startsAt: iso("10:45") });

    expect(response.status).toBe(201);
  });

  it("ignores other instructors' sessions", async () => {
    const otherCourse = await createCourse();

    const response = await create(otherCourse.id, { locationId: north, startsAt: iso("10:30") });

    expect(response.status).toBe(201);
    expect(travel.routeCalls).toBe(0);
  });

  it("ignores sessions on another day", async () => {
    const response = await create(courseB, { locationId: north, startsAt: iso("11:00", "2026-12-08") });

    expect(response.status).toBe(201);
    expect(travel.routeCalls).toBe(0);
  });

  it("saves despite a conflict when an admin overrides it", async () => {
    const response = await create(courseB, { locationId: north, startsAt: iso("11:00"), ignoreConflicts: true });

    expect(response.status).toBe(201);
    expect(response).toSatisfyApiSpec();
  });

  it("makes a session one lesson (45 minutes) long when no end is given", async () => {
    const response = await create(courseB, { locationId: campus, roomId: room, startsAt: iso("13:00") });

    expect(response.status).toBe(201);
    expect(response.body.data.endsAt).toBe(iso("13:45"));
  });

  describe("online sessions", () => {
    it("are taught from the school", async () => {
      const online = await createLocation({ name: "Online", online: true });
      // The session before is at North Site, so the trip is North Site → the school.
      await createSession({ courseId: courseA, locationId: north, startsAt: new Date(iso("07:00")), endsAt: new Date(iso("07:45")) });

      const response = await create(courseB, { locationId: online.id, roomId: room, startsAt: iso("08:00") });

      expect(response.status).toBe(409);
      expect(response.body.error.message).toContain("from North Site to Main Campus");
    });

    it("are taught from their own location when one is set", async () => {
      const online = await createLocation({ name: "Online from North", online: true, teachFromId: north });
      await createSession({ courseId: courseA, locationId: north, startsAt: new Date(iso("07:00")), endsAt: new Date(iso("07:45")) });

      const response = await create(courseB, { locationId: online.id, startsAt: iso("08:00") });

      expect(response.status).toBe(201);
    });
  });

  describe("when travel time can't be checked", () => {
    it("saves with a warning when Digitransit can't be reached", async () => {
      travel.unavailable = true;

      const response = await create(courseB, { locationId: north, startsAt: iso("11:00") });

      expect(response.status).toBe(201);
      expect(response).toSatisfyApiSpec();
      expect(response.body.warnings).toEqual([
        "Travel time from Main Campus to North Site wasn't checked: Digitransit could not be reached.",
      ]);
    });

    it("saves with a warning when the date is past the published timetables", async () => {
      travel.timetablesMissing = true;

      const response = await create(courseB, { locationId: north, startsAt: iso("11:00") });

      expect(response.status).toBe(201);
      expect(response.body.warnings).toEqual([expect.stringContaining("timetables for that date aren't available yet")]);
    });

    it("saves with a warning when a location has no address", async () => {
      const unknown = await createLocation({ name: "Client office" });

      const response = await create(courseB, { locationId: unknown.id, startsAt: iso("11:00") });

      expect(response.status).toBe(201);
      expect(response.body.warnings).toEqual([
        "Travel time from Main Campus to Client office wasn't checked: Client office has no address that Digitransit can find.",
      ]);
    });

    it("looks up and saves coordinates for an address that hasn't been looked up yet", async () => {
      travel.addAddress("Pohjoinen tie 1, Helsinki", NORTH);
      const site = await createLocation({ name: "New North", address: "Pohjoinen tie 1, Helsinki" });

      const response = await create(courseB, { locationId: site.id, startsAt: iso("11:00") });

      expect(response.status).toBe(409);
      expect(travel.geocodeCalls).toBe(1);
      expect(await prisma.location.findUniqueOrThrow({ where: { id: site.id } })).toMatchObject(NORTH);
    });
  });

  describe("PATCH", () => {
    let movable: number;

    beforeEach(async () => {
      // 14:00–14:45 at North Site, well clear of the school session.
      movable = (await createSession({ courseId: courseB, locationId: north, startsAt: new Date(iso("12:00")) })).id;
    });

    it("rejects moving a session where there isn't time to travel", async () => {
      const response = await request(app)
        .patch(`/sessions/${movable}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ startsAt: iso("11:00"), endsAt: iso("11:45") });

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("INSUFFICIENT_TRAVEL_TIME");
    });

    it("lets an admin override, but not an instructor", async () => {
      const move = { startsAt: iso("11:00"), endsAt: iso("11:45"), ignoreConflicts: true };

      const asInstructor = await request(app)
        .patch(`/users/me/sessions/${movable}`)
        .set("Authorization", `Bearer ${await loginAs(instructor)}`)
        .send(move);
      expect(asInstructor.status).toBe(409);
      expect(asInstructor).toSatisfyApiSpec();

      const asAdmin = await request(app)
        .patch(`/sessions/${movable}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send(move);
      expect(asAdmin.status).toBe(200);
    });

    it("doesn't check a change that keeps the place and time", async () => {
      travel.unavailable = true;

      const response = await request(app)
        .patch(`/sessions/${movable}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ content: "New content", locationId: north });

      expect(response.status).toBe(200);
      expect(response.body.warnings).toBeUndefined();
      expect(travel.routeCalls).toBe(0);
    });

    it("doesn't count the session being moved as its own conflict", async () => {
      const response = await request(app)
        .patch(`/sessions/${movable}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ startsAt: iso("12:15"), endsAt: iso("13:00") });

      expect(response.status).toBe(200);
    });
  });

  describe("course reassignment", () => {
    // Far ahead, since only sessions that haven't ended are checked.
    const future = (time: string) => new Date(iso(time, "2099-12-07"));
    let marco: Awaited<ReturnType<typeof createUser>>;

    beforeEach(async () => {
      marco = await createUser({ role: "instructor", firstName: "Marco", secondName: "Bennett" });
      const marcoCourse = await createCourse({ instructorId: marco.id, title: "German for Travel" });
      // Marco teaches at North Site 13:00–13:45; course A's session ends at the school at 12:45.
      await createSession({ courseId: marcoCourse.id, locationId: north, startsAt: future("11:00") });
      await createSession({ courseId: courseA, locationId: campus, startsAt: future("10:00") });
    });

    const reassign = (body: Record<string, unknown>) =>
      request(app).patch(`/courses/${courseA}`).set("Authorization", `Bearer ${adminToken}`).send(body);

    it("rejects giving a course to an instructor who can't get to its sessions", async () => {
      const response = await reassign({ instructorId: marco.id });

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("INSUFFICIENT_TRAVEL_TIME");
      expect(response.body.error.message).toBe(
        "Not enough time to travel from Main Campus to North Site: needs 45 min (35 min travel + 10 min buffer), " +
        "gap is 15 min. Finnish Foundations ends at 12:45 and German for Travel starts at 13:00 on Mon 7 Dec.",
      );
      expect((await prisma.course.findUniqueOrThrow({ where: { id: courseA } })).instructorId).toBe(instructor.id);
    });

    it("rejects giving a course to an instructor who is teaching at the same time", async () => {
      // A course of its own, whose only session overlaps Marco's.
      const overlapping = await createCourse({ instructorId: instructor.id });
      await createSession({ courseId: overlapping.id, locationId: north, startsAt: future("11:15") });

      const response = await request(app)
        .patch(`/courses/${overlapping.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ instructorId: marco.id });

      expect(response.status).toBe(409);
      expect(response.body.error).toEqual({
        code: "INSTRUCTOR_DOUBLE_BOOKED",
        message: "Marco Bennett already teaches German for Travel from 13:00 to 13:45 on Mon 7 Dec.",
      });
    });

    it("lets an admin override", async () => {
      const response = await reassign({ instructorId: marco.id, ignoreConflicts: true });

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data.instructorId).toBe(marco.id);
    });

    it("ignores sessions that have already ended", async () => {
      const pastCourse = await createCourse({ instructorId: instructor.id });
      const marcoPast = await createCourse({ instructorId: marco.id });
      await createSession({ courseId: pastCourse.id, locationId: campus, startsAt: new Date("2020-03-02T10:00:00Z") });
      await createSession({ courseId: marcoPast.id, locationId: campus, startsAt: new Date("2020-03-02T10:00:00Z") });

      const response = await request(app)
        .patch(`/courses/${pastCourse.id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ instructorId: marco.id });

      expect(response.status).toBe(200);
    });

    it("saves with a warning when Digitransit can't be reached", async () => {
      travel.unavailable = true;

      const response = await reassign({ instructorId: marco.id });

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.warnings).toEqual([
        "Travel time from Main Campus to North Site wasn't checked: Digitransit could not be reached.",
      ]);
    });

    it("doesn't check an update that keeps the instructor", async () => {
      travel.unavailable = true;

      const response = await reassign({ title: "Renamed", instructorId: instructor.id });

      expect(response.status).toBe(200);
      expect(response.body.warnings).toBeUndefined();
      expect(travel.routeCalls).toBe(0);
    });
  });
});
