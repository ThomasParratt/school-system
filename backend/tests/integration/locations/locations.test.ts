import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { prisma } from "../../../src/lib/prisma.js";
import { createLocation } from "../factories/locationFactory.js";
import { createSession } from "../factories/sessionFactory.js";
import { loginAsAdmin, loginAsInstructor, loginAsStudent } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";
import { useFakeTravel } from "../helpers/travel.js";

const CAMPUS = { latitude: 60.17, longitude: 24.94 };

describe("/locations", () => {
  const travel = useFakeTravel();
  travel.addAddress("Kaivokatu 1, Helsinki", CAMPUS);

  afterEach(async () => {
    await cleanupTestData();
  });

  describe("GET", () => {
    it("lists every location by name, for admins and instructors", async () => {
      const north = await createLocation({ name: "North Site" });
      const campus = await createLocation({ name: "Main Campus" });

      for (const token of [await loginAsAdmin(), await loginAsInstructor()]) {
        const response = await request(app).get("/locations").set("Authorization", `Bearer ${token}`);
        expect(response.status).toBe(200);
        expect(response).toSatisfyApiSpec();
        expect(response.body.data.map((l: { id: number }) => l.id)).toEqual([campus.id, north.id]);
      }
    });

    it("is not for students", async () => {
      const response = await request(app).get("/locations").set("Authorization", `Bearer ${await loginAsStudent()}`);
      expect(response.status).toBe(403);
    });
  });

  describe("POST", () => {
    it("creates a location and looks its address up", async () => {
      const token = await loginAsAdmin();

      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Main Campus", address: "Kaivokatu 1, Helsinki" });

      expect(response.status).toBe(201);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data).toMatchObject({ name: "Main Campus", ...CAMPUS, online: false, isSchool: false });
      expect(response.body.warnings).toBeUndefined();
    });

    it("saves the address as Digitransit has it, looking near the school first", async () => {
      const school = await createLocation({ isSchool: true, latitude: 60.1, longitude: 24.9 });
      travel.addAddress("kaivokatu 1", CAMPUS, "Kaivokatu 1, Helsinki");

      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Main Campus", address: "kaivokatu 1" });

      expect(response.status).toBe(201);
      expect(response.body.data.address).toBe("Kaivokatu 1, Helsinki");
      expect(travel.lastNear).toEqual({ latitude: school.latitude, longitude: school.longitude });
    });

    it("rejects an address Digitransit can't find", async () => {
      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Nowhere", address: "Nonexistent Street 99" });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("ADDRESS_NOT_FOUND");
      expect(await prisma.location.count()).toBe(0);
    });

    it("saves without coordinates, with a warning, when Digitransit can't be reached", async () => {
      travel.unavailable = true;

      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Main Campus", address: "Kaivokatu 1, Helsinki" });

      expect(response.status).toBe(201);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data).toMatchObject({ latitude: null, longitude: null });
      expect(response.body.warnings).toEqual([expect.stringContaining("couldn't be looked up")]);
    });

    it("creates an online location without looking anything up", async () => {
      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Online", online: true });

      expect(response.status).toBe(201);
      expect(response.body.data).toMatchObject({ online: true, address: null, teachFromId: null });
      expect(travel.geocodeCalls).toBe(0);
    });

    it.each([
      ["an online location with an address", { online: true, address: "Kaivokatu 1, Helsinki" }],
      ["a teachFromId on a location that isn't online", { teachFromId: 1 }],
    ])("rejects %s", async (_case, fields) => {
      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Bad", ...fields });

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    });

    it("rejects an online location taught from another online location", async () => {
      const online = await createLocation({ online: true });

      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Online 2", online: true, teachFromId: online.id });

      expect(response.status).toBe(400);
    });

    it("doesn't let a new location become the school", async () => {
      const school = await createLocation({ isSchool: true });

      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "New school", isSchool: true });

      expect(response.status).toBe(201);
      expect(response.body.data.isSchool).toBe(false);
      expect((await prisma.location.findUniqueOrThrow({ where: { id: school.id } })).isSchool).toBe(true);
    });

    it("rejects a duplicate name", async () => {
      await createLocation({ name: "Main Campus" });

      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Main Campus" });

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("LOCATION_EXISTS");
    });

    it("is admin only", async () => {
      const response = await request(app)
        .post("/locations")
        .set("Authorization", `Bearer ${await loginAsInstructor()}`)
        .send({ name: "Main Campus" });

      expect(response.status).toBe(403);
    });
  });

  describe("PATCH", () => {
    it("looks a new address up", async () => {
      const location = await createLocation({ name: "Main Campus" });

      const response = await request(app)
        .patch(`/locations/${location.id}`)
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ address: "Kaivokatu 1, Helsinki" });

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data).toMatchObject(CAMPUS);
    });

    it("doesn't look the address up again when it hasn't changed", async () => {
      const location = await createLocation({ address: "Kaivokatu 1, Helsinki", ...CAMPUS });

      const response = await request(app)
        .patch(`/locations/${location.id}`)
        .set("Authorization", `Bearer ${await loginAsAdmin()}`)
        .send({ name: "Renamed", address: "Kaivokatu 1, Helsinki" });

      expect(response.status).toBe(200);
      expect(response.body.data).toMatchObject({ name: "Renamed", ...CAMPUS });
      expect(travel.geocodeCalls).toBe(0);
    });

    it("rejects an empty update and a missing location", async () => {
      const token = await loginAsAdmin();
      const location = await createLocation();

      const empty = await request(app).patch(`/locations/${location.id}`).set("Authorization", `Bearer ${token}`).send({});
      expect(empty.status).toBe(400);
      expect(empty.body.error.code).toBe("EMPTY_UPDATE");

      const missing = await request(app).patch("/locations/999999999").set("Authorization", `Bearer ${token}`).send({ name: "X" });
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe("LOCATION_NOT_FOUND");
    });
  });

  describe("the school", () => {
    it("can have its name and address changed, but can't be made online or stop being the school", async () => {
      const school = await createLocation({ name: "School", isSchool: true });
      const token = await loginAsAdmin();

      const renamed = await request(app)
        .patch(`/locations/${school.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ name: "Main school", address: "Kaivokatu 1, Helsinki", isSchool: false });
      expect(renamed.status).toBe(200);
      expect(renamed.body.data).toMatchObject({ name: "Main school", isSchool: true, ...CAMPUS });

      const online = await request(app)
        .patch(`/locations/${school.id}`)
        .set("Authorization", `Bearer ${token}`)
        .send({ online: true, address: null });
      expect(online.status).toBe(400);
      expect(online.body.error.message).toBe("The school can't be an online location");
    });

    it("can't be deleted", async () => {
      const school = await createLocation({ isSchool: true });

      const response = await request(app)
        .delete(`/locations/${school.id}`)
        .set("Authorization", `Bearer ${await loginAsAdmin()}`);

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("SCHOOL_LOCATION");
      expect(await prisma.location.count({ where: { id: school.id } })).toBe(1);
    });
  });

  describe("DELETE", () => {
    it("refuses a location that sessions use", async () => {
      const location = await createLocation();
      await createSession({ locationId: location.id });

      const response = await request(app)
        .delete(`/locations/${location.id}`)
        .set("Authorization", `Bearer ${await loginAsAdmin()}`);

      expect(response.status).toBe(409);
      expect(response).toSatisfyApiSpec();
      expect(response.body.error.code).toBe("LOCATION_IN_USE");
    });

    it("deletes an unused location, and its online locations go back to the school", async () => {
      const site = await createLocation();
      const online = await createLocation({ online: true, teachFromId: site.id });

      const response = await request(app)
        .delete(`/locations/${site.id}`)
        .set("Authorization", `Bearer ${await loginAsAdmin()}`);

      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect((await prisma.location.findUniqueOrThrow({ where: { id: online.id } })).teachFromId).toBeNull();
    });
  });
});
