import request from "supertest";
import app from "../../../src/app.js";
import { prisma } from "../../../src/lib/prisma.js";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { loginAsAdmin, loginAsStudent } from "../helpers/auth.js";
import { createSession } from "../factories/sessionFactory.js";
import { createLocation } from "../factories/locationFactory.js";
import { cleanupTestData } from "../helpers/cleanup.js";

describe("PATCH /sessions/:id", () => {
  let sessionId: number;
  let room202: number;

  beforeEach(async () => {
    room202 = (await createLocation({ name: "Room 202" })).id;
    const session = await createSession();
    sessionId = session.id;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await cleanupTestData();
  });

  it("should update session location", async () => {
    const token = await loginAsAdmin();

    const response = await request(app)
      .patch(`/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ locationId: room202 });

    expect(response.status).toBe(200);
    expect(response.body.data.location).toBe("Room 202");
    expect(response.body.data.id).toBe(sessionId);
    expect(response).toSatisfyApiSpec();
  });

  it("should reject unauthenticated request", async () => {
    const response = await request(app).patch(`/sessions/${sessionId}`);

    expect(response.status).toBe(401);
    expect(response).toSatisfyApiSpec();
  });

  it("should reject unauthorized role", async () => {
    const token = await loginAsStudent();

    const response = await request(app)
      .patch(`/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ locationId: room202 });

    expect(response.status).toBe(403);
    expect(response).toSatisfyApiSpec();
  });

  it("should reject empty update", async () => {
    const token = await loginAsAdmin();

    const response = await request(app)
      .patch(`/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(400);
    expect(response).toSatisfyApiSpec();
  });

  it("should not leak database errors", async () => {
    const token = await loginAsAdmin();
    vi.spyOn(prisma.classSession, "update").mockRejectedValueOnce(new Error("Invalid `prisma` invocation in /srv/app/src/routes/secret.ts"));
    vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(app)
      .patch(`/sessions/${sessionId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ locationId: room202 });

    expect(response.status).toBe(500);
    expect(response.body.error).toEqual({ message: expect.any(String), code: "UPDATE_SESSION_ERROR" });
    expect(JSON.stringify(response.body)).not.toContain("prisma");
    expect(response).toSatisfyApiSpec();
  });
});
