import request from "supertest";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/config/database.js", () => ({
  checkDatabaseHealth: vi.fn().mockResolvedValue({ ok: true, latencyMs: 5 }),
  disconnectDatabase: vi.fn().mockResolvedValue(undefined),
  db: {},
}));

const { app } = await import("../../src/app.js");

describe("Phase 1: Core API & Health Check", () => {
  it("GET /health returns 200 with database status and X-Request-Id", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeTruthy();
    expect(res.body).toMatchObject({
      success: true,
      data: {
        status: "ok",
        database: { ok: true },
      },
    });
  });

  it("GET /api/v1 returns API metadata", async () => {
    const res = await request(app).get("/api/v1");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      data: {
        name: "IRON HOUSE FITNESS API",
        version: "v1",
      },
    });
  });

  it("GET /api/v1/non-existent returns standardized 404", async () => {
    const res = await request(app).get("/api/v1/non-existent");
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      error: {
        code: "NOT_FOUND",
      },
    });
  });
});
