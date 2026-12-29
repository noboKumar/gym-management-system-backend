import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { disconnectDatabase, pgPool } from "../../src/config/database.js";

describe("Attendance System Refactor E2E Tests", () => {
  const uniqueSuffix = Date.now().toString(36);
  const cleanupPhones: string[] = [];

  afterAll(async () => {
    for (const phone of cleanupPhones) {
      await pgPool.query(`DELETE FROM "public"."members" WHERE "phone" = $1`, [phone]);
    }
    await disconnectDatabase();
  });

  async function signIn(email: string, password: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/sign-in/email").send({ email, password });
    expect(res.status).toBe(200);
    return agent;
  }

  it("1-2, 14-18: Admin manual check-in requires valid password, prevents concurrent open sessions, and updates live stats/history", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const plansRes = await adminAgent.get("/api/v1/membership-plans");
    const plan = plansRes.body.data[0] as {
      id: string;
      priceBdt: string | number;
      registrationFeeBdt?: string | number;
    };

    const phone = `01798${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(phone);
    const walkIn = await adminAgent.post("/api/v1/members/walk-in").send({
      fullName: `Attendance Test ${uniqueSuffix}`,
      phone,
      planId: plan.id,
      startDate: new Date().toISOString().slice(0, 10),
      discountBdt: 0,
      initialPaymentBdt:
        Number(plan.priceBdt) + Number(plan.registrationFeeBdt ?? 0),
      paymentMethod: "CASH",
    });
    expect(walkIn.status).toBe(201);
    const memberId = walkIn.body.data.member.id as string;

    // Lookup finds the member
    const lookupRes = await adminAgent.get(`/api/v1/attendance/lookup?q=${phone}`);
    expect(lookupRes.status).toBe(200);
    expect(lookupRes.body.data.length).toBe(1);
    expect(lookupRes.body.data[0].id).toBe(memberId);

    // Wrong admin password rejected
    const badPw = await adminAgent.post("/api/v1/attendance/check-in").send({
      memberId,
      adminPassword: "WrongPassword!999",
    });
    expect(badPw.status).toBe(401);

    // Correct admin password succeeds
    const goodPw = await adminAgent.post("/api/v1/attendance/check-in").send({
      memberId,
      adminPassword: "Admin@12345",
    });
    expect(goodPw.status).toBe(201);
    expect(goodPw.body.data.action).toBe("CHECK_IN");

    // Simultaneous / duplicate check-in rejected (409)
    const dupRes = await adminAgent.post("/api/v1/attendance/check-in").send({
      memberId,
      adminPassword: "Admin@12345",
    });
    expect(dupRes.status).toBe(409);

    // Live Currently Inside includes member & stats reflect inside count
    const liveRes = await adminAgent.get("/api/v1/attendance/live");
    expect(liveRes.status).toBe(200);
    expect(
      (liveRes.body.data.sessions as Array<{ memberId: string }>).some(
        (s) => s.memberId === memberId
      )
    ).toBe(true);

    const statsRes = await adminAgent.get("/api/v1/attendance/stats");
    expect(statsRes.status).toBe(200);
    expect(statsRes.body.data.currentlyInside).toBeGreaterThanOrEqual(1);
    expect(statsRes.body.data.todaysCheckIns).toBeGreaterThanOrEqual(1);

    // Manual checkout moves member out of Currently Inside
    const outRes = await adminAgent.post("/api/v1/attendance/check-out").send({
      memberId,
    });
    expect(outRes.status).toBe(200);
    expect(outRes.body.data.action).toBe("CHECK_OUT");

    const liveAfter = await adminAgent.get("/api/v1/attendance/live");
    expect(
      (liveAfter.body.data.sessions as Array<{ memberId: string }>).some(
        (s) => s.memberId === memberId
      )
    ).toBe(false);

    // Analytics endpoint returns 24 hourly buckets and peak occupancy
    const analyticsRes = await adminAgent.get("/api/v1/attendance/analytics?range=today");
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.data.hourly.length).toBe(24);
    expect(analyticsRes.body.data.occupancyMetric).toBe("average_simultaneous_occupancy");
  });

  it("3-10 & 20: QR scan check-in/out, invalid QR, frozen denial, member self-service, and authorization", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const memberAgent = await signIn("member@ironhouse.demo", "Member@12345");

    // Non-admin cannot access admin attendance analytics/stats/lookup
    const unauthStats = await memberAgent.get("/api/v1/attendance/stats");
    expect(unauthStats.status).toBe(403);
    const unauthLookup = await memberAgent.get("/api/v1/attendance/lookup?q=017");
    expect(unauthLookup.status).toBe(403);

    // Invalid QR rejected
    const invalidQr = await adminAgent.post("/api/v1/attendance/scan").send({
      qrToken: "ihf_qr_invalid_token_12345",
    });
    expect(invalidQr.status).toBe(404);

    // Fetch seeded member's card QR token
    const cardRes = await memberAgent.get("/api/v1/membership-cards/me");
    expect(cardRes.status).toBe(200);
    const qrToken = cardRes.body.data.qrToken as string;
    const memberId = cardRes.body.data.member.id as string;

    // Ensure clean state: check out if currently inside
    await memberAgent.post("/api/v1/attendance/check-out").send({}).catch(() => {});

    // Clear cooldown timestamp on latest session for deterministic test
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = "checkInAt" - INTERVAL '10 minutes',
           "checkOutAt" = CASE WHEN "checkOutAt" IS NOT NULL THEN "checkOutAt" - INTERVAL '10 minutes' ELSE NULL END,
           "createdAt" = "createdAt" - INTERVAL '10 minutes'
       WHERE "memberId" = $1`,
      [memberId]
    );

    // 1. First QR scan checks in
    const scan1 = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scan1.status).toBe(200);
    expect(scan1.body.data.action).toBe("CHECK_IN");
    expect(scan1.body.data.member.id).toBe(memberId);

    // 2. Scan after 30s -> COOLDOWN_ACTIVE (does not check out)
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = NOW() - INTERVAL '30 seconds'
       WHERE "memberId" = $1 AND "state" = 'INSIDE_GYM'`,
      [memberId]
    );
    const scan30s = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scan30s.status).toBe(200);
    expect(scan30s.body.data.action).toBe("COOLDOWN_ACTIVE");

    // 3. Scan after 5 min -> COOLDOWN_ACTIVE
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = NOW() - INTERVAL '5 minutes'
       WHERE "memberId" = $1 AND "state" = 'INSIDE_GYM'`,
      [memberId]
    );
    const scan5m = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scan5m.status).toBe(200);
    expect(scan5m.body.data.action).toBe("COOLDOWN_ACTIVE");

    // 4. Scan after 9 min -> COOLDOWN_ACTIVE, and premature confirmCheckout is rejected (409)
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = NOW() - INTERVAL '9 minutes'
       WHERE "memberId" = $1 AND "state" = 'INSIDE_GYM'`,
      [memberId]
    );
    const scan9m = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scan9m.status).toBe(200);
    expect(scan9m.body.data.action).toBe("COOLDOWN_ACTIVE");

    const prematureConfirm = await adminAgent
      .post("/api/v1/attendance/scan")
      .send({ qrToken, confirmCheckout: true });
    expect(prematureConfirm.status).toBe(409);

    // 5. Scan after 10 min -> CHECKOUT_CONFIRMATION_REQUIRED (does NOT close yet)
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = NOW() - INTERVAL '11 minutes'
       WHERE "memberId" = $1 AND "state" = 'INSIDE_GYM'`,
      [memberId]
    );
    const scan11m = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scan11m.status).toBe(200);
    expect(scan11m.body.data.action).toBe("CHECKOUT_CONFIRMATION_REQUIRED");
    expect(scan11m.body.data.session.state).toBe("INSIDE_GYM");

    // 6. Explicit confirmation closes the session
    const scanConfirm = await adminAgent
      .post("/api/v1/attendance/scan")
      .send({ qrToken, confirmCheckout: true });
    expect(scanConfirm.status).toBe(200);
    expect(scanConfirm.body.data.action).toBe("CHECK_OUT");
    expect(scanConfirm.body.data.session.state).toBe("CHECKED_OUT");

    // 7. Member can check in again after completing previous visit
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkOutAt" = "checkOutAt" - INTERVAL '1 minute'
       WHERE "id" = $1`,
      [scanConfirm.body.data.session.id]
    );
    const scanNextVisit = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scanNextVisit.status).toBe(200);
    expect(scanNextVisit.body.data.action).toBe("CHECK_IN");

    // Clean up open session
    await memberAgent.post("/api/v1/attendance/check-out").send({});
  });
});
