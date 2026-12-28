import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { hashPassword } from "../../src/common/utils/crypto.js";
import { toDecimal } from "../../src/common/utils/money.js";
import { db, disconnectDatabase } from "../../src/config/database.js";

const runId = Date.now().toString(36);
const slugA = `test-gym-a-${runId}`;
const slugB = `test-gym-b-${runId}`;

let tenantAId = "";
let tenantBId = "";
let adminACookie = "";
let trainerACookie = "";
let memberACookie = "";
let adminBCookie = "";
let planAId = "";
let memberAId = "";
let memberBId = "";
let trainerAId = "";
let membershipAId = "";
let qrTokenA = "";
let terminalKeyA = "";

describe("End-to-End Multi-Tenant Gym SaaS API", () => {
  beforeAll(async () => {
    const passHash = await hashPassword("TestPass@123");

    const tenantA = await db.orm.public.Tenant.create({
      slug: slugA,
      name: "Test Gym A",
      isActive: true,
    });
    tenantAId = tenantA.id;
    await db.orm.public.GymSettings.create({
      tenantId: tenantAId,
      gymName: "Test Gym A",
      currency: "BDT",
      timezone: "Asia/Dhaka",
      attendanceCooldownSec: 0,
      allowDueCheckIn: false,
    });

    const tenantB = await db.orm.public.Tenant.create({
      slug: slugB,
      name: "Test Gym B",
      isActive: true,
    });
    tenantBId = tenantB.id;
    await db.orm.public.GymSettings.create({
      tenantId: tenantBId,
      gymName: "Test Gym B",
      currency: "BDT",
      timezone: "Asia/Dhaka",
      attendanceCooldownSec: 0,
    });

    await db.orm.public.User.create({
      tenantId: tenantAId,
      email: "admin-a@test.bd",
      phone: "01799000001",
      passwordHash: passHash,
      fullName: "Admin A",
      role: "ADMIN",
      status: "ACTIVE",
    });
    const trainerUser = await db.orm.public.User.create({
      tenantId: tenantAId,
      email: "trainer-a@test.bd",
      phone: "01799000002",
      passwordHash: passHash,
      fullName: "Trainer A",
      role: "TRAINER",
      status: "ACTIVE",
    });
    const memberUser = await db.orm.public.User.create({
      tenantId: tenantAId,
      email: "member-a@test.bd",
      phone: "01799000003",
      passwordHash: passHash,
      fullName: "Member A",
      role: "MEMBER",
      status: "ACTIVE",
    });
    await db.orm.public.User.create({
      tenantId: tenantBId,
      email: "admin-b@test.bd",
      phone: "01799000004",
      passwordHash: passHash,
      fullName: "Admin B",
      role: "ADMIN",
      status: "ACTIVE",
    });

    const trainer = await db.orm.public.Trainer.create({
      tenantId: tenantAId,
      userId: trainerUser.id,
      fullName: "Trainer A",
      phone: "01799000002",
      specializations: ["Strength"],
      compensationModel: "SALARY",
      baseSalaryBdt: toDecimal(20000),
      perSessionRateBdt: toDecimal(0),
      commissionPercent: toDecimal(0),
      status: "ACTIVE",
    });
    trainerAId = trainer.id;

    const memberA = await db.orm.public.Member.create({
      tenantId: tenantAId,
      userId: memberUser.id,
      memberCode: "TEST-A-1",
      fullName: "Member A",
      phone: "01799000003",
      approvalStatus: "APPROVED",
      status: "PENDING",
      assignedTrainerId: trainerAId,
    });
    memberAId = memberA.id;

    const memberB = await db.orm.public.Member.create({
      tenantId: tenantBId,
      memberCode: "TEST-B-1",
      fullName: "Member B",
      phone: "01799000005",
      approvalStatus: "APPROVED",
      status: "ACTIVE",
    });
    memberBId = memberB.id;

    const plan = await db.orm.public.MembershipPlan.create({
      tenantId: tenantAId,
      slug: "monthly-test",
      name: "Monthly Test",
      durationType: "MONTHLY",
      durationDays: 30,
      priceBdt: toDecimal(2000),
      registrationFeeBdt: toDecimal(500),
      features: ["Gym"],
      isPopular: false,
      isActive: true,
    });
    planAId = plan.id;
  });

  afterAll(async () => {
    if (tenantAId) {
      await db.orm.public.Tenant.where({ id: tenantAId }).deleteFirst();
    }
    if (tenantBId) {
      await db.orm.public.Tenant.where({ id: tenantBId }).deleteFirst();
    }
    await disconnectDatabase();
  });

  it("rejects invalid login credentials and logs in valid users with HttpOnly cookies", async () => {
    const bad = await request(app).post("/api/v1/auth/login").send({
      identifier: "admin-a@test.bd",
      password: "WrongPassword",
      tenantSlug: slugA,
    });
    expect(bad.status).toBe(401);

    const loginAdminA = await request(app).post("/api/v1/auth/login").send({
      identifier: "admin-a@test.bd",
      password: "TestPass@123",
      tenantSlug: slugA,
    });
    expect(loginAdminA.status).toBe(200);
    adminACookie = loginAdminA.headers["set-cookie"]?.[0] ?? "";
    expect(adminACookie).toContain("ihf_session=");
    expect(adminACookie).toContain("HttpOnly");

    const loginTrainerA = await request(app).post("/api/v1/auth/login").send({
      identifier: "trainer-a@test.bd",
      password: "TestPass@123",
      tenantSlug: slugA,
    });
    trainerACookie = loginTrainerA.headers["set-cookie"]?.[0] ?? "";

    const loginMemberA = await request(app).post("/api/v1/auth/login").send({
      identifier: "member-a@test.bd",
      password: "TestPass@123",
      tenantSlug: slugA,
    });
    memberACookie = loginMemberA.headers["set-cookie"]?.[0] ?? "";

    const loginAdminB = await request(app).post("/api/v1/auth/login").send({
      identifier: "admin-b@test.bd",
      password: "TestPass@123",
      tenantSlug: slugB,
    });
    adminBCookie = loginAdminB.headers["set-cookie"]?.[0] ?? "";
  });

  it("enforces role restrictions and cross-tenant isolation", async () => {
    const memberCreatePlan = await request(app)
      .post("/api/v1/membership-plans")
      .set("Cookie", memberACookie)
      .send({
        name: "Hack Plan",
        slug: "hack-plan",
        durationType: "MONTHLY",
        durationDays: 30,
        priceBdt: 1000,
      });
    expect(memberCreatePlan.status).toBe(403);

    const crossTenantFetch = await request(app)
      .get(`/api/v1/members/${memberBId}`)
      .set("Cookie", adminACookie);
    expect(crossTenantFetch.status).toBe(404);

    const mismatchHeader = await request(app)
      .get("/api/v1/members")
      .set("Cookie", adminACookie)
      .set("X-Tenant-ID", tenantBId);
    expect(mismatchHeader.status).toBe(403);
    expect(mismatchHeader.body.error.code).toBe("TENANT_MISMATCH");

    expect(adminBCookie).toBeTruthy();
  });

  it("manages membership creation, partial & verified payments, duplicate ref prevention, and freeze/unfreeze", async () => {
    const createMs = await request(app)
      .post("/api/v1/memberships")
      .set("Cookie", adminACookie)
      .send({
        memberId: memberAId,
        planId: planAId,
        activateImmediately: true,
      });
    expect(createMs.status).toBe(201);
    membershipAId = createMs.body.data.id;
    expect(createMs.body.data.status).toBe("ACTIVE");
    expect(createMs.body.data.paymentStatus).toBe("UNPAID");

    // Partial payment (1200 of 2000)
    const pay1 = await request(app)
      .post("/api/v1/payments")
      .set("Cookie", adminACookie)
      .send({
        memberId: memberAId,
        membershipId: membershipAId,
        purpose: "MEMBERSHIP",
        method: "BKASH",
        amountBdt: 1200,
        transactionRef: `TRX-${runId}-1`,
        senderMobile: "01799000003",
        verifyImmediately: true,
      });
    expect(pay1.status).toBe(201);

    // Duplicate transactionRef blocked
    const dupPay = await request(app)
      .post("/api/v1/payments")
      .set("Cookie", adminACookie)
      .send({
        memberId: memberAId,
        membershipId: membershipAId,
        purpose: "MEMBERSHIP",
        method: "BKASH",
        amountBdt: 800,
        transactionRef: `TRX-${runId}-1`,
        verifyImmediately: true,
      });
    expect(dupPay.status).toBe(409);

    // Member submits remaining 800 (defaults to PENDING_VERIFICATION)
    const pay2 = await request(app)
      .post("/api/v1/payments")
      .set("Cookie", memberACookie)
      .send({
        membershipId: membershipAId,
        purpose: "MEMBERSHIP",
        method: "NAGAD",
        amountBdt: 800,
        transactionRef: `TRX-${runId}-2`,
        senderMobile: "01799000003",
      });
    expect(pay2.status).toBe(201);
    expect(pay2.body.data.verificationStatus).toBe("PENDING_VERIFICATION");

    // Admin verifies pay2 -> membership becomes PAID with 0 due
    const verifyRes = await request(app)
      .post(`/api/v1/payments/${pay2.body.data.id}/verify`)
      .set("Cookie", adminACookie)
      .send({ decision: "VERIFIED" });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe("VERIFIED");

    const msCheck = await request(app)
      .get(`/api/v1/memberships?memberId=${memberAId}`)
      .set("Cookie", adminACookie);
    expect(msCheck.body.data[0].paymentStatus).toBe("PAID");
    expect(Number(msCheck.body.data[0].dueAmountBdt)).toBe(0);

    // Freeze & Unfreeze
    const freezeRes = await request(app)
      .post(`/api/v1/memberships/${membershipAId}/freeze`)
      .set("Cookie", adminACookie)
      .send({});
    expect(freezeRes.status).toBe(200);
    expect(freezeRes.body.data.status).toBe("FROZEN");

    const unfreezeRes = await request(app)
      .post(`/api/v1/memberships/${membershipAId}/unfreeze`)
      .set("Cookie", adminACookie)
      .send({});
    expect(unfreezeRes.status).toBe(200);
    expect(unfreezeRes.body.data.status).toBe("ACTIVE");
  });

  it("handles unified attendance: self check-in, duplicate prevention, and QR scanner check-out", async () => {
    const cardRes = await request(app)
      .get("/api/v1/membership-cards/me")
      .set("Cookie", memberACookie);
    expect(cardRes.status).toBe(200);
    qrTokenA = cardRes.body.data.qrToken;
    expect(qrTokenA).toMatch(/^ihf_qr_/);

    const termRes = await request(app)
      .post("/api/v1/scanner-terminals")
      .set("Cookie", adminACookie)
      .send({ name: "Test Gate", location: "Lobby" });
    expect(termRes.status).toBe(201);
    terminalKeyA = termRes.body.data.terminalKey;

    // Self check-in
    const checkInRes = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Cookie", memberACookie)
      .send({});
    expect(checkInRes.status).toBe(201);
    expect(checkInRes.body.data.action).toBe("CHECK_IN");

    // Duplicate check-in blocked
    const dupCheckIn = await request(app)
      .post("/api/v1/attendance/check-in")
      .set("Cookie", memberACookie)
      .send({});
    expect(dupCheckIn.status).toBe(409);

    // Cross-method QR scanner check-out
    const qrOutRes = await request(app)
      .post("/api/v1/attendance/scan")
      .set("X-Terminal-Key", terminalKeyA)
      .send({ qrToken: qrTokenA });
    expect(qrOutRes.status).toBe(200);
    expect(qrOutRes.body.data.action).toBe("CHECK_OUT");
    expect(qrOutRes.body.data.session.checkOutMethod).toBe("QR_SCANNER");
    expect(qrOutRes.body.data.session.durationMinutes).toBeGreaterThanOrEqual(0);
  });

  it("enforces workout plan visibility (DRAFT vs PUBLISHED) and preserves Bengali Unicode", async () => {
    const createWp = await request(app)
      .post("/api/v1/workout-plans")
      .set("Cookie", trainerACookie)
      .send({
        memberId: memberAId,
        title: "শক্তি বৃদ্ধি প্রোগ্রাম",
        language: "BN",
        trainerNotes: "প্রতিদিন পর্যাপ্ত পানি পান করুন",
        days: [
          {
            dayNumber: 1,
            title: "প্রথম দিন",
            isRestDay: false,
            exercises: [{ sortOrder: 1, name: "স্কোয়াট", sets: 3, reps: "10" }],
          },
        ],
      });
    expect(createWp.status).toBe(201);
    const wpId = createWp.body.data.id;

    // Member cannot see DRAFT plan
    const draftView = await request(app)
      .get(`/api/v1/workout-plans/${memberAId}`)
      .set("Cookie", memberACookie);
    expect(draftView.status).toBe(200);
    expect(draftView.body.data.length).toBe(0);

    // Publish plan
    const pubRes = await request(app)
      .post(`/api/v1/workout-plans/${wpId}/publish`)
      .set("Cookie", trainerACookie);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.data.status).toBe("PUBLISHED");

    // Member now sees PUBLISHED plan with intact Bengali text
    const pubView = await request(app)
      .get(`/api/v1/workout-plans/${memberAId}`)
      .set("Cookie", memberACookie);
    expect(pubView.status).toBe(200);
    expect(pubView.body.data.length).toBe(1);
    expect(pubView.body.data[0].title).toBe("শক্তি বৃদ্ধি প্রোগ্রাম");
  });

  it("revokes session on logout", async () => {
    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Cookie", memberACookie);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await request(app)
      .get("/api/v1/auth/me")
      .set("Cookie", memberACookie);
    expect(meAfterLogout.status).toBe(401);
  });
});
