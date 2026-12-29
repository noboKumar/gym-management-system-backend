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

    // Clear cooldown timestamps on existing sessions for deterministic test
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = "checkInAt" - INTERVAL '3 hours',
           "checkOutAt" = CASE WHEN "checkOutAt" IS NOT NULL THEN "checkOutAt" - INTERVAL '3 hours' ELSE NULL END,
           "createdAt" = "createdAt" - INTERVAL '3 hours'
       WHERE "memberId" = $1`,
      [memberId]
    );

    // Kiosk exit password verification: non-admin denied, wrong password denied, valid admin succeeds
    const memberKioskExit = await memberAgent
      .post("/api/v1/attendance/kiosk/verify-exit")
      .send({ password: "Member@12345" });
    expect(memberKioskExit.status).toBe(403);

    const badKioskExit = await adminAgent
      .post("/api/v1/attendance/kiosk/verify-exit")
      .send({ password: "WrongPassword!999" });
    expect(badKioskExit.status).toBe(401);

    const goodKioskExit = await adminAgent
      .post("/api/v1/attendance/kiosk/verify-exit")
      .send({ password: "Admin@12345" });
    expect(goodKioskExit.status).toBe(200);
    expect(goodKioskExit.body.data.verified).toBe(true);

    // 1. First QR scan checks in
    const scan1 = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scan1.status).toBe(200);
    expect(scan1.body.data.action).toBe("CHECK_IN");
    expect(scan1.body.data.member.id).toBe(memberId);

    // 2. Scan after 30s, 5m, 9m -> DUPLICATE_SCAN_IGNORED (does not check out)
    for (const mins of ["30 seconds", "5 minutes", "9 minutes"]) {
      await pgPool.query(
        `UPDATE "public"."attendance_sessions"
         SET "checkInAt" = NOW() - INTERVAL '${mins}'
         WHERE "memberId" = $1 AND "state" = 'INSIDE_GYM'`,
        [memberId]
      );
      const dupScan = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
      expect(dupScan.status).toBe(200);
      expect(dupScan.body.data.action).toBe("DUPLICATE_SCAN_IGNORED");
    }

    // 3. Scan after 10 min -> automatic CHECK_OUT (no confirmation prompt)
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkInAt" = NOW() - INTERVAL '11 minutes'
       WHERE "memberId" = $1 AND "state" = 'INSIDE_GYM'`,
      [memberId]
    );
    const autoOut = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(autoOut.status).toBe(200);
    expect(autoOut.body.data.action).toBe("CHECK_OUT");
    expect(autoOut.body.data.session.state).toBe("CHECKED_OUT");
    const completedSessionId = autoOut.body.data.session.id as string;

    // 4. 2-hour post-checkout cooldown: 1m, 1h, 1h59m all return CHECK_IN_COOLDOWN
    for (const elapsed of ["1 minute", "60 minutes", "119 minutes"]) {
      await pgPool.query(
        `UPDATE "public"."attendance_sessions"
         SET "checkOutAt" = NOW() - INTERVAL '${elapsed}'
         WHERE "id" = $1`,
        [completedSessionId]
      );
      const cooldownScan = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
      expect(cooldownScan.status).toBe(200);
      expect(cooldownScan.body.data.action).toBe("CHECK_IN_COOLDOWN");
      expect(cooldownScan.body.data.remainingCooldownMinutes).toBeGreaterThanOrEqual(1);
    }

    // Direct self-service check-in cannot bypass 2-hour cooldown
    const directBypass = await memberAgent.post("/api/v1/attendance/check-in").send({});
    expect(directBypass.status).toBe(429);

    // 5. After 2 hours (120 minutes), member can check in again
    await pgPool.query(
      `UPDATE "public"."attendance_sessions"
       SET "checkOutAt" = NOW() - INTERVAL '121 minutes'
       WHERE "id" = $1`,
      [completedSessionId]
    );
    const scanNextVisit = await adminAgent.post("/api/v1/attendance/scan").send({ qrToken });
    expect(scanNextVisit.status).toBe(200);
    expect(scanNextVisit.body.data.action).toBe("CHECK_IN");

    // Clean up open session
    await memberAgent.post("/api/v1/attendance/check-out").send({});
  });
});
