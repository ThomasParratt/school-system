import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import app from "../../../src/app.js";
import { createRoom } from "../factories/roomFactory.js";
import { loginAsAdmin, loginAsInstructor, loginAsStudent } from "../helpers/auth.js";
import { cleanupTestData } from "../helpers/cleanup.js";

describe("/rooms", () => {
  afterEach(async () => {
    await cleanupTestData();
  });

  it("lists rooms for admins and instructors, but not students", async () => {
    const room = await createRoom({ name: "LEARN 2" });

    for (const token of [await loginAsAdmin(), await loginAsInstructor()]) {
      const response = await request(app).get("/rooms").set("Authorization", `Bearer ${token}`);
      expect(response.status).toBe(200);
      expect(response).toSatisfyApiSpec();
      expect(response.body.data).toEqual([{ id: room.id, name: "LEARN 2", sortOrder: 0 }]);
    }

    const asStudent = await request(app).get("/rooms").set("Authorization", `Bearer ${await loginAsStudent()}`);
    expect(asStudent.status).toBe(403);
  });

  it("creates, renames and deletes a room", async () => {
    const token = await loginAsAdmin();

    const created = await request(app).post("/rooms").set("Authorization", `Bearer ${token}`).send({ name: " SPEAK 5 ", sortOrder: 2 });
    expect(created.status).toBe(201);
    expect(created).toSatisfyApiSpec();
    expect(created.body.data).toMatchObject({ name: "SPEAK 5", sortOrder: 2 });

    const id = created.body.data.id;
    const renamed = await request(app).patch(`/rooms/${id}`).set("Authorization", `Bearer ${token}`).send({ name: "SPEAK 6" });
    expect(renamed.status).toBe(200);
    expect(renamed).toSatisfyApiSpec();
    expect(renamed.body.data).toMatchObject({ name: "SPEAK 6", sortOrder: 2 });

    const removed = await request(app).delete(`/rooms/${id}`).set("Authorization", `Bearer ${token}`);
    expect(removed.status).toBe(200);
    expect(removed).toSatisfyApiSpec();
  });

  it("rejects a duplicate name, an empty update and a missing room", async () => {
    const token = await loginAsAdmin();
    const room = await createRoom({ name: "THINK 6" });

    const duplicate = await request(app).post("/rooms").set("Authorization", `Bearer ${token}`).send({ name: "THINK 6" });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe("ROOM_EXISTS");

    const empty = await request(app).patch(`/rooms/${room.id}`).set("Authorization", `Bearer ${token}`).send({});
    expect(empty.body.error.code).toBe("EMPTY_UPDATE");

    const missing = await request(app).delete("/rooms/999999999").set("Authorization", `Bearer ${token}`);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("ROOM_NOT_FOUND");
  });

  it("is managed by admins only", async () => {
    const response = await request(app).post("/rooms").set("Authorization", `Bearer ${await loginAsInstructor()}`).send({ name: "X" });
    expect(response.status).toBe(403);
  });
});
