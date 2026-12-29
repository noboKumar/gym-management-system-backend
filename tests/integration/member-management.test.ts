import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { disconnectDatabase, pgPool } from "../../src/config/database.js";

describe("Admin Member Management Refactor E2E Tests", () => {
  const uniqueSuffix = Date.now().toString(36);
  const cleanupEmails: string[] = [];
  const cleanupPhones: string[] = [];

  afterAll(async () => {
    for (const phone of cleanupPhones) {
      await pgPool.query(`DELETE FROM "public"."members" WHERE "phone" = $1`, [phone]);
    }
    for (const email of cleanupEmails) {
      await pgPool.query(`DELETE FROM "public"."users" WHERE "email" = $1`, [email]);
      await pgPool.query(`DELETE FROM "public"."user" WHERE "email" = $1`, [email]);
    }
    await disconnectDatabase();
  });

  async function signUp(name: string, email: string, password: string) {
    cleanupEmails.push(email);
    const agent = request.agent(app);
    await agent.post("/api/auth/sign-up/email").send({ name, email, password });
    return agent;
  }

  async function signIn(email: string, password: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/sign-in/email").send({ email, password });
    expect(res.status).toBe(200);
    return agent;
  }

  it("1-3 & 10: Pending applications are excluded from Members, approved appear, rejected stay USER, duplicate approval prevented", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const plansRes = await adminAgent.get("/api/v1/membership-plans");
    expect(plansRes.status).toBe(200);
    const planId = plansRes.body.data[0].id as string;

    // Pending applicant
    const pendingEmail = `pend_${uniqueSuffix}@ironhouse.test`;
    const pendingPhone = `01781${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(pendingPhone);
    const pendingAgent = await signUp("Pending Applicant", pendingEmail, "Password@12345");

    const applyRes = await pendingAgent.post("/api/v1/members/join-requests").send({
      fullName: "Pending Applicant",
      phone: pendingPhone,
      email: pendingEmail,
      planId,
      notes: "Want to join",
    });
    expect(applyRes.status).toBe(201);
    const pendingAppId = applyRes.body.data.id as string;

    // 1. Pending application must NOT appear in Members directory
    const membersBefore = await adminAgent.get("/api/v1/members?limit=100");
    expect(membersBefore.status).toBe(200);
    expect(
      membersBefore.body.data.some((m: { phone: string }) => m.phone === pendingPhone)
    ).toBe(false);

    // 2. Approve application -> appears in Members directory
    const approveRes = await adminAgent
      .patch(`/api/v1/membership-applications/${pendingAppId}/approve`)
      .send({});
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.application.status).toBe("APPROVED");

    // 10. Duplicate approval must fail with 409
    const dupApprove = await adminAgent
      .patch(`/api/v1/membership-applications/${pendingAppId}/approve`)
      .send({});
    expect(dupApprove.status).toBe(409);

    const membersAfter = await adminAgent.get("/api/v1/members?limit=100");
    expect(
      membersAfter.body.data.some((m: { phone: string }) => m.phone === pendingPhone)
    ).toBe(true);

    // 3. Rejected applicant remains USER and does not appear in Members
    const rejEmail = `rej_${uniqueSuffix}@ironhouse.test`;
    const rejPhone = `01782${String(Date.now()).slice(-6)}`;
    const rejAgent = await signUp("Rejected Applicant", rejEmail, "Password@12345");
    const rejApply = await rejAgent.post("/api/v1/members/join-requests").send({
      fullName: "Rejected Applicant",
      phone: rejPhone,
      email: rejEmail,
    });
    expect(rejApply.status).toBe(201);

    const rejRes = await adminAgent
      .patch(`/api/v1/membership-applications/${rejApply.body.data.id}/reject`)
      .send({ rejectionReason: "Incomplete docs" });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.data.application.status).toBe("REJECTED");

    const meRej = await rejAgent.get("/api/v1/auth/me");
    expect(meRej.body.data.user.role).toBe("USER");

    const membersAfterRej = await adminAgent.get("/api/v1/members?limit=100");
    expect(
      membersAfterRej.body.data.some((m: { phone: string }) => m.phone === rejPhone)
    ).toBe(false);
  });

  it("4-7 & 10: Walk-in partial payment, member detail, freeze/unfreeze, and renewal preserve history", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const plansRes = await adminAgent.get("/api/v1/membership-plans");
    const plan = plansRes.body.data[0] as {
      id: string;
      priceBdt: string;
      registrationFeeBdt: string;
    };

    const walkInPhone = `01783${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(walkInPhone);

    // 4 & 5. Walk-in registration with partial Cash payment
    const walkInRes = await adminAgent.post("/api/v1/members/walk-in").send({
      fullName: "WalkIn Partial",
      phone: walkInPhone,
      planId: plan.id,
      includeRegistrationFee: true,
      discountBdt: 0,
      initialPaymentBdt: 500,
      paymentMethod: "CASH",
    });
    expect(walkInRes.status).toBe(201);

    const memberId = walkInRes.body.data.member.id as string;
    const membershipId = walkInRes.body.data.membership.id as string;
    expect(walkInRes.body.data.membership.paymentStatus).toBe("PARTIALLY_PAID");
    expect(Number(walkInRes.body.data.membership.dueAmountBdt)).toBeGreaterThan(0);

    // Member detail returns memberships, payments, card, and financialSummary
    const detailRes = await adminAgent.get(`/api/v1/members/${memberId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.memberships.length).toBe(1);
    expect(detailRes.body.data.payments.length).toBe(1);
    expect(detailRes.body.data.card).toBeTruthy();

    // 6. Freeze & Unfreeze preserve membership history
    const freezeRes = await adminAgent
      .post(`/api/v1/memberships/${membershipId}/freeze`)
      .send({ notes: "Medical leave" });
    expect(freezeRes.status).toBe(200);
    expect(freezeRes.body.data.status).toBe("FROZEN");

    const unfreezeRes = await adminAgent
      .post(`/api/v1/memberships/${membershipId}/unfreeze`)
      .send({});
    expect(unfreezeRes.status).toBe(200);
    expect(unfreezeRes.body.data.status).toBe("ACTIVE");

    // 7. Renewal preserves previous membership record
    const renewRes = await adminAgent
      .post(`/api/v1/memberships/${membershipId}/renew`)
      .send({
        planId: plan.id,
        initialPaymentBdt: 1000,
        paymentMethod: "CASH",
        activateImmediately: true,
      });
    expect(renewRes.status).toBe(201);

    // 10. Duplicate renewal for same period is prevented (409)
    const dupRenew = await adminAgent
      .post(`/api/v1/memberships/${membershipId}/renew`)
      .send({
        planId: plan.id,
        activateImmediately: true,
      });
    expect(dupRenew.status).toBe(409);

    const detailAfter = await adminAgent.get(`/api/v1/members/${memberId}`);
    expect(detailAfter.body.data.memberships.length).toBe(2);
    expect(detailAfter.body.data.payments.length).toBe(2);
  });

  it("8 & 9: Unauthorized users and cross-tenant requests are rejected", async () => {
    const userAgent = await signIn("user@ironhouse.demo", "User@12345");
    const walkInAttempt = await userAgent.post("/api/v1/members/walk-in").send({
      fullName: "Unauthorized",
      phone: "01700000888",
      planId: "00000000-0000-0000-0000-000000000000",
    });
    expect(walkInAttempt.status).toBe(403);

    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const crossTenant = await adminAgent
      .get("/api/v1/members")
      .set("X-Tenant-ID", "00000000-0000-0000-0000-000000000000");
    expect(crossTenant.status).toBe(403);
  });

  it("Sorting: /api/v1/membership-applications supports latest (default), oldest, pagination, and rejects invalid sort", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");

    const latestRes = await adminAgent.get("/api/v1/membership-applications?limit=50");
    expect(latestRes.status).toBe(200);
    const latestItems = latestRes.body.data as Array<{ id: string; createdAt: string }>;
    expect(latestItems.length).toBeGreaterThanOrEqual(2);
    expect(
      new Date(latestItems[0].createdAt).getTime() >=
        new Date(latestItems[latestItems.length - 1].createdAt).getTime()
    ).toBe(true);

    const oldestRes = await adminAgent.get(
      "/api/v1/membership-applications?sort=oldest&limit=50"
    );
    expect(oldestRes.status).toBe(200);
    const oldestItems = oldestRes.body.data as Array<{ id: string; createdAt: string }>;
    expect(
      new Date(oldestItems[0].createdAt).getTime() <=
        new Date(oldestItems[oldestItems.length - 1].createdAt).getTime()
    ).toBe(true);
    expect(oldestItems[0].id).toBe(latestItems[latestItems.length - 1].id);

    const page1Oldest = await adminAgent.get(
      "/api/v1/membership-applications?sort=oldest&page=1&limit=1"
    );
    expect(page1Oldest.status).toBe(200);
    expect(page1Oldest.body.data[0].id).toBe(oldestItems[0].id);

    const invalidSort = await adminAgent.get(
      "/api/v1/membership-applications?sort=arbitrary_sql"
    );
    expect(invalidSort.status).toBe(400);
  });

  it("Welcome celebration: newly approved member sees showWelcome=true once, acknowledge persists across sessions, USER denied", async () => {
    const email = `welcome_${uniqueSuffix}@ironhouse.test`;
    const phone = `01789${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(phone);

    const userAgent = await signUp("Welcome Member", email, "Password@12345");
    const applyRes = await userAgent.post("/api/v1/members/join-requests").send({
      fullName: "Welcome Member",
      phone,
      email,
    });
    expect(applyRes.status).toBe(201);

    // Pending USER cannot access member dashboard or acknowledge-welcome
    const pendingDash = await userAgent.get("/api/v1/dashboard/member");
    expect(pendingDash.status).toBe(403);
    const pendingAck = await userAgent.post("/api/v1/members/me/acknowledge-welcome");
    expect(pendingAck.status).toBe(403);

    // Admin approves
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const approveRes = await adminAgent
      .patch(`/api/v1/membership-applications/${applyRes.body.data.id}/approve`)
      .send({});
    expect(approveRes.status).toBe(200);

    // First visit to member dashboard -> showWelcome: true & gymName present
    const dash1 = await userAgent.get("/api/v1/dashboard/member");
    expect(dash1.status).toBe(200);
    expect(dash1.body.data.showWelcome).toBe(true);
    expect(dash1.body.data.gymName).toBe("IRON HOUSE FITNESS");

    // Acknowledge welcome (idempotent)
    const ack1 = await userAgent.post("/api/v1/members/me/acknowledge-welcome");
    expect(ack1.status).toBe(200);
    expect(ack1.body.data.acknowledged).toBe(true);
    expect(ack1.body.data.welcomeAcknowledgedAt).toBeTruthy();

    const ack2 = await userAgent.post("/api/v1/members/me/acknowledge-welcome");
    expect(ack2.status).toBe(200);
    expect(ack2.body.data.welcomeAcknowledgedAt).toBe(ack1.body.data.welcomeAcknowledgedAt);

    // Refresh / new session -> showWelcome: false
    const freshAgent = await signIn(email, "Password@12345");
    const dash2 = await freshAgent.get("/api/v1/dashboard/member");
    expect(dash2.status).toBe(200);
    expect(dash2.body.data.showWelcome).toBe(false);

    // Pre-existing approved member (backfilled) -> showWelcome: false
    const seededMemberAgent = await signIn("member@ironhouse.demo", "Member@12345");
    const seededDash = await seededMemberAgent.get("/api/v1/dashboard/member");
    expect(seededDash.status).toBe(200);
    expect(seededDash.body.data.showWelcome).toBe(false);
  });

  it("New Member Request notifications: created on submit, mark-as-read preserves pending count, new request re-alerts, final review resolves while preserving history", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");

    // 1. User A submits a membership application
    const emailA = `notif_a_${uniqueSuffix}@ironhouse.test`;
    const phoneA = `01791${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(phoneA);
    const userAgentA = await signUp("Notif User A", emailA, "Password@12345");
    const applyA = await userAgentA.post("/api/v1/members/join-requests").send({
      fullName: "Notif User A",
      phone: phoneA,
      email: emailA,
    });
    expect(applyA.status).toBe(201);
    const appIdA = applyA.body.data.id as string;

    // 2. Admin sees unread NEW_MEMBER_REQUEST notification & dashboard pending count
    const notifRes1 = await adminAgent.get("/api/v1/notifications");
    expect(notifRes1.status).toBe(200);
    expect(notifRes1.body.meta.unreadMemberRequestCount).toBeGreaterThanOrEqual(1);
    expect(notifRes1.body.meta.pendingRequestsCount).toBeGreaterThanOrEqual(1);
    const matchingNotifsA = (notifRes1.body.data as Array<{ id: string; entityId: string; isRead: boolean; type: string }>).filter(
      (n) => n.type === "NEW_MEMBER_REQUEST" && n.entityId === appIdA
    );
    expect(matchingNotifsA.length).toBe(1);
    expect(matchingNotifsA[0].isRead).toBe(false);

    const dash1 = await adminAgent.get("/api/v1/dashboard/admin");
    expect(dash1.status).toBe(200);
    expect(dash1.body.data.pendingMemberRequestsCount).toBeGreaterThanOrEqual(1);
    expect(dash1.body.data.latestPendingRequest).toBeTruthy();

    // 3. Admin marks member request notifications as read
    const markReadRes = await adminAgent.post("/api/v1/notifications/member-requests/read");
    expect(markReadRes.status).toBe(200);

    // Unread indicator disappears, but pending count remains & application is still PENDING
    const notifRes2 = await adminAgent.get("/api/v1/notifications");
    expect(notifRes2.status).toBe(200);
    expect(notifRes2.body.meta.unreadMemberRequestCount).toBe(0);
    expect(notifRes2.body.meta.pendingRequestsCount).toBeGreaterThanOrEqual(1);

    const appCheckA = await adminAgent.get(`/api/v1/membership-applications/${appIdA}`);
    expect(appCheckA.status).toBe(200);
    expect(appCheckA.body.data.status).toBe("PENDING");

    // 4. Another application arrives -> new unread alert appears
    const emailB = `notif_b_${uniqueSuffix}@ironhouse.test`;
    const phoneB = `01792${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(phoneB);
    const userAgentB = await signUp("Notif User B", emailB, "Password@12345");
    const applyB = await userAgentB.post("/api/v1/members/join-requests").send({
      fullName: "Notif User B",
      phone: phoneB,
      email: emailB,
    });
    expect(applyB.status).toBe(201);
    const appIdB = applyB.body.data.id as string;

    const notifRes3 = await adminAgent.get("/api/v1/notifications");
    expect(notifRes3.status).toBe(200);
    expect(notifRes3.body.meta.unreadMemberRequestCount).toBeGreaterThanOrEqual(1);

    // 5. Approve A, reject B (and any other pending requests if any, though in test DB let's check)
    const approveA = await adminAgent
      .patch(`/api/v1/membership-applications/${appIdA}/approve`)
      .send({});
    expect(approveA.status).toBe(200);

    const rejectB = await adminAgent
      .patch(`/api/v1/membership-applications/${appIdB}/reject`)
      .send({ rejectionReason: "Test rejection" });
    expect(rejectB.status).toBe(200);

    // Notification history is preserved (never deleted)
    const notifRes4 = await adminAgent.get("/api/v1/notifications");
    expect(notifRes4.status).toBe(200);
    const allIds = (notifRes4.body.data as Array<{ entityId: string }>).map((n) => n.entityId);
    expect(allIds).toContain(appIdA);
    expect(allIds).toContain(appIdB);

    // Cross-tenant / unauthorized check: ordinary USER cannot call /notifications/member-requests/read
    const userMarkRead = await userAgentB.post("/api/v1/notifications/member-requests/read");
    expect(userMarkRead.status).toBe(403);
  });
});
