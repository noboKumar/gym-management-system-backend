import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { db, disconnectDatabase, pgPool } from "../../src/config/database.js";

describe("Better Auth & User Lifecycle Integration Tests", () => {
  const uniqueSuffix = Date.now().toString(36);
  const createdAuthEmails: string[] = [];

  afterAll(async () => {
    for (const email of createdAuthEmails) {
      await pgPool.query(`DELETE FROM "public"."users" WHERE "email" = $1`, [email]);
      await pgPool.query(`DELETE FROM "public"."user" WHERE "email" = $1`, [email]);
    }
    await disconnectDatabase();
  });

  async function signUpUser(name: string, email: string, password: string, extraBody?: Record<string, unknown>) {
    createdAuthEmails.push(email);
    const agent = request.agent(app);
    const res = await agent
      .post("/api/auth/sign-up/email")
      .send({ name, email, password, ...extraBody });
    return { agent, res };
  }

  async function signInUser(email: string, password: string) {
    const agent = request.agent(app);
    const res = await agent
      .post("/api/auth/sign-in/email")
      .send({ email, password });
    return { agent, res };
  }

  it("Test A: Public registration creates Better Auth user with default USER role and blocks admin/trainer/member endpoints", async () => {
    const email = `reg_${uniqueSuffix}@ironhouse.test`;
    const { agent, res } = await signUpUser("Test Applicant", email, "Password@12345");
    expect(res.status).toBe(200);
    expect(res.body?.user?.email).toBe(email);

    const meRes = await agent.get("/api/v1/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe("USER");

    const adminRes = await agent.get("/api/v1/dashboard/admin");
    expect(adminRes.status).toBe(403);

    const trainerRes = await agent.get("/api/v1/dashboard/trainer");
    expect(trainerRes.status).toBe(403);

    const cardRes = await agent.get("/api/v1/membership-cards/me");
    expect(cardRes.status).toBe(403);
  });

  it("Test B: USER submits membership application, ADMIN approves it, user becomes MEMBER", async () => {
    const email = `approve_${uniqueSuffix}@ironhouse.test`;
    const phone = `01799${String(Date.now()).slice(-6)}`;
    const { agent: userAgent } = await signUpUser("Approve Applicant", email, "Password@12345");

    const applyRes = await userAgent.post("/api/v1/members/join-requests").send({
      fullName: "Approve Applicant",
      phone,
      email,
      notes: "Strength training",
    });
    expect(applyRes.status).toBe(201);
    expect(applyRes.body.data.status).toBe("PENDING");

    // Duplicate pending application must fail
    const dupRes = await userAgent.post("/api/v1/members/join-requests").send({
      fullName: "Approve Applicant",
      phone,
      email,
      notes: "Duplicate attempt",
    });
    expect(dupRes.status).toBe(409);

    const { agent: adminAgent, res: adminLogin } = await signInUser(
      "admin@ironhouse.demo",
      "Admin@12345"
    );
    expect(adminLogin.status).toBe(200);

    const reviewRes = await adminAgent
      .post(`/api/v1/members/join-requests/${applyRes.body.data.id}/review`)
      .send({ decision: "APPROVED" });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe("APPROVED");

    // User now resolves as MEMBER with a Member profile (separate from paid membership)
    const meAfter = await userAgent.get("/api/v1/auth/me");
    expect(meAfter.status).toBe(200);
    expect(meAfter.body.data.user.role).toBe("MEMBER");
    expect(meAfter.body.data.member).toBeTruthy();
    expect(meAfter.body.data.member.approvalStatus).toBe("APPROVED");

    const memberDash = await userAgent.get("/api/v1/dashboard/member");
    expect(memberDash.status).toBe(200);
  });

  it("Test C: Rejected application leaves user as USER and denies member access", async () => {
    const email = `reject_${uniqueSuffix}@ironhouse.test`;
    const phone = `01899${String(Date.now()).slice(-6)}`;
    const { agent: userAgent } = await signUpUser("Reject Applicant", email, "Password@12345");

    const applyRes = await userAgent.post("/api/v1/members/join-requests").send({
      fullName: "Reject Applicant",
      phone,
      email,
      notes: "Test rejection",
    });
    expect(applyRes.status).toBe(201);

    const { agent: adminAgent } = await signInUser("admin@ironhouse.demo", "Admin@12345");
    const reviewRes = await adminAgent
      .post(`/api/v1/members/join-requests/${applyRes.body.data.id}/review`)
      .send({ decision: "REJECTED", notes: "Incomplete documents" });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe("REJECTED");

    const meAfter = await userAgent.get("/api/v1/auth/me");
    expect(meAfter.body.data.user.role).toBe("USER");

    const memberDash = await userAgent.get("/api/v1/dashboard/member");
    expect(memberDash.status).toBe(403);
  });

  it("Test D: ADMIN creates trainer with Better Auth account and TRAINER role", async () => {
    const trainerEmail = `coach_${uniqueSuffix}@ironhouse.test`;
    const trainerPhone = `01999${String(Date.now()).slice(-6)}`;
    createdAuthEmails.push(trainerEmail);

    const { agent: adminAgent } = await signInUser("admin@ironhouse.demo", "Admin@12345");
    const createRes = await adminAgent.post("/api/v1/trainers").send({
      fullName: "Coach Test",
      phone: trainerPhone,
      email: trainerEmail,
      password: "TrainerPass@123",
      specializations: ["Strength", "HIIT"],
      compensationModel: "SALARY",
      baseSalaryBdt: 25000,
    });
    expect(createRes.status).toBe(201);
    expect(JSON.stringify(createRes.body)).not.toContain("TrainerPass@123");

    const { agent: trainerAgent, res: loginRes } = await signInUser(
      trainerEmail,
      "TrainerPass@123"
    );
    expect(loginRes.status).toBe(200);

    const meRes = await trainerAgent.get("/api/v1/auth/me");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.role).toBe("TRAINER");

    const trainerDash = await trainerAgent.get("/api/v1/dashboard/trainer");
    expect(trainerDash.status).toBe(200);

    const adminDash = await trainerAgent.get("/api/v1/dashboard/admin");
    expect(adminDash.status).toBe(403);

    // Clean up trainer record
    await db.orm.public.Trainer.where({ id: createRes.body.data.id }).updateFirst({
      deletedAt: new Date(),
    });
  });

  it("Test E: Prevents role escalation and cross-tenant spoofing", async () => {
    const email = `esc_${uniqueSuffix}@ironhouse.test`;
    const { agent: userAgent, res } = await signUpUser("Escalation Test", email, "Password@12345", {
      role: "ADMIN",
    });
    expect(res.status).toBe(200);

    const meRes = await userAgent.get("/api/v1/auth/me");
    expect(meRes.body.data.user.role).toBe("USER");

    const createTrainerAttempt = await userAgent.post("/api/v1/trainers").send({
      fullName: "Hack Coach",
      phone: "01700000999",
    });
    expect(createTrainerAttempt.status).toBe(403);

    const spoofTenantRes = await userAgent
      .get("/api/v1/auth/me")
      .set("X-Tenant-ID", "00000000-0000-0000-0000-000000000000");
    expect(spoofTenantRes.status).toBe(403);
  });

  it("Test F: Session persists across requests and is invalidated on logout", async () => {
    const { agent, res: loginRes } = await signInUser("user@ironhouse.demo", "User@12345");
    expect(loginRes.status).toBe(200);

    const me1 = await agent.get("/api/v1/auth/me");
    expect(me1.status).toBe(200);
    expect(me1.body.data.user.role).toBe("USER");

    const logoutRes = await agent.post("/api/auth/sign-out");
    expect(logoutRes.status).toBe(200);

    const me2 = await agent.get("/api/v1/auth/me");
    expect(me2.status).toBe(401);
  });

  it("Test G: GET /api/v1/dashboard/member returns 200 for seeded MEMBER, 403 for USER, and 401 without session", async () => {
    const unauthRes = await request(app).get("/api/v1/dashboard/member");
    expect(unauthRes.status).toBe(401);

    const { agent: userAgent } = await signInUser("user@ironhouse.demo", "User@12345");
    const userDashRes = await userAgent.get("/api/v1/dashboard/member");
    expect(userDashRes.status).toBe(403);

    const { agent: memberAgent, res: memberLogin } = await signInUser(
      "member@ironhouse.demo",
      "Member@12345"
    );
    expect(memberLogin.status).toBe(200);

    const memberDashRes = await memberAgent.get("/api/v1/dashboard/member");
    expect(memberDashRes.status).toBe(200);
    expect(memberDashRes.body.success).toBe(true);
    expect(memberDashRes.body.data.member.memberCode).toBe("IH-1001");
    expect(memberDashRes.body.data.currentMembership).toBeTruthy();

    const crossTenantRes = await memberAgent
      .get("/api/v1/dashboard/member")
      .set("X-Tenant-ID", "00000000-0000-0000-0000-000000000000");
    expect(crossTenantRes.status).toBe(403);
  });

  it("Test H: /api/v1/membership-applications approve/reject & /api/v1/membership-cards/me stability + QR attendance", async () => {
    const email = `appflow_${uniqueSuffix}@ironhouse.test`;
    const phone = `01699${String(Date.now()).slice(-6)}`;
    const { agent: userAgent } = await signUpUser("App Flow User", email, "Password@12345");

    // Submit application
    const applyRes = await userAgent.post("/api/v1/members/join-requests").send({
      fullName: "App Flow User",
      phone,
      email,
      notes: "Need ID card after approval",
    });
    expect(applyRes.status).toBe(201);
    const appId = applyRes.body.data.id as string;

    // Pending user cannot access /membership-cards/me
    const cardBefore = await userAgent.get("/api/v1/membership-cards/me");
    expect(cardBefore.status).toBe(403);

    // Admin lists and approves via /api/v1/membership-applications
    const { agent: adminAgent } = await signInUser("admin@ironhouse.demo", "Admin@12345");
    const listRes = await adminAgent.get("/api/v1/membership-applications?status=PENDING");
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.some((a: { id: string }) => a.id === appId)).toBe(true);

    const approveRes = await adminAgent
      .patch(`/api/v1/membership-applications/${appId}/approve`)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.application.status).toBe("APPROVED");
    expect(approveRes.body.data.member.approvalStatus).toBe("APPROVED");

    // Duplicate approve must fail with 409
    const dupApprove = await adminAgent
      .patch(`/api/v1/membership-applications/${appId}/approve`)
      .send({});
    expect(dupApprove.status).toBe(409);

    // Promoted member can fetch their card and qrToken stays stable
    const card1 = await userAgent.get("/api/v1/membership-cards/me");
    expect(card1.status).toBe(200);
    expect(card1.body.data.member.approvalStatus).toBe("APPROVED");
    expect(card1.body.data.qrToken).toMatch(/^ihf_qr_/);

    const card2 = await userAgent.get("/api/v1/membership-cards/me");
    expect(card2.status).toBe(200);
    expect(card2.body.data.qrToken).toBe(card1.body.data.qrToken);

    // Seeded active member's QR token validates for attendance scan
    const { agent: seededMemberAgent } = await signInUser(
      "member@ironhouse.demo",
      "Member@12345"
    );
    const seededCard = await seededMemberAgent.get("/api/v1/membership-cards/me");
    expect(seededCard.status).toBe(200);
    const qrToken = seededCard.body.data.qrToken as string;
    expect(qrToken).toBeTruthy();

    const scanRes = await adminAgent
      .post("/api/v1/attendance/scan")
      .send({ qrToken });
    expect([200, 201]).toContain(scanRes.status);

    // Attendance summary for newly promoted member (empty history) returns consistent arrays & zeros
    const promotedMemberId = approveRes.body.data.member.id as string;
    const emptyAttRes = await userAgent.get(`/api/v1/attendance/member/${promotedMemberId}`);
    expect(emptyAttRes.status).toBe(200);
    expect(Array.isArray(emptyAttRes.body.data.sessions)).toBe(true);
    expect(emptyAttRes.body.data.sessions).toEqual([]);
    expect(emptyAttRes.body.data.totalVisits).toBe(0);
    expect(emptyAttRes.body.data.totalDuration).toBe(0);

    // Attendance summary for seeded member (populated from scanRes) returns sessions array
    const seededMemberId = seededCard.body.data.member.id as string;
    const popAttRes = await seededMemberAgent.get(`/api/v1/attendance/member/${seededMemberId}`);
    expect(popAttRes.status).toBe(200);
    expect(Array.isArray(popAttRes.body.data.sessions)).toBe(true);
    expect(popAttRes.body.data.sessions.length).toBeGreaterThanOrEqual(1);
    expect(popAttRes.body.data.sessions[0].checkInMethod).toBeTruthy();
    expect(popAttRes.body.data.sessions[0].method).toBe(
      popAttRes.body.data.sessions[0].checkInMethod
    );

    // Cross-member attendance summary access must be denied (403)
    const crossAttRes = await userAgent.get(`/api/v1/attendance/member/${seededMemberId}`);
    expect(crossAttRes.status).toBe(403);
  });
});
