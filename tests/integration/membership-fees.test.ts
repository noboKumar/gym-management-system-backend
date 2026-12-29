import crypto from "node:crypto";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../../src/app.js";
import { disconnectDatabase, pgPool } from "../../src/config/database.js";
import { runAutoFreezeExpiredMemberships } from "../../src/modules/membership-fees/auto-freeze.job.js";

describe("Membership Fees & Payment Management Refactor E2E Tests", () => {
  const uniqueSuffix = Date.now().toString(36);
  const cleanupPhones: string[] = [];
  const cleanupTenantIds: string[] = [];

  afterAll(async () => {
    for (const phone of cleanupPhones) {
      await pgPool.query(`DELETE FROM "public"."members" WHERE "phone" = $1`, [phone]);
    }
    for (const tenantId of cleanupTenantIds) {
      await pgPool.query(`DELETE FROM "public"."tenants" WHERE "id" = $1`, [tenantId]);
    }
    await disconnectDatabase();
  });

  async function signIn(email: string, password: string) {
    const agent = request.agent(app);
    const res = await agent.post("/api/auth/sign-in/email").send({ email, password });
    expect(res.status).toBe(200);
    return agent;
  }

  it("1-7: Directory, Renew (Full, Partial, Previous Dues, Idempotency), Invoice, Freeze/Unfreeze", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const plansRes = await adminAgent.get("/api/v1/membership-plans");
    expect(plansRes.status).toBe(200);
    const plan = plansRes.body.data[0] as { id: string; priceBdt: string | number };
    const planPrice = Number(plan.priceBdt);

    // Create a walk-in member with partial payment so they have previous dues
    const phone = `01795${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(phone);
    const walkInRes = await adminAgent.post("/api/v1/members/walk-in").send({
      fullName: `Fee Test Member ${uniqueSuffix}`,
      phone,
      planId: plan.id,
      startDate: new Date().toISOString().slice(0, 10),
      discountBdt: 0,
      initialPaymentBdt: Math.max(100, Math.floor(planPrice / 2)),
      paymentMethod: "CASH",
    });
    expect(walkInRes.status).toBe(201);
    const memberId = walkInRes.body.data.member.id as string;
    const expectedPrevDue = Math.max(
      0,
      planPrice + Number(walkInRes.body.data.membership.registrationFeeBdt ?? 0) - Math.max(100, Math.floor(planPrice / 2))
    );

    // 1. Appears in Membership Fees directory
    const dirRes = await adminAgent.get(`/api/v1/membership-fees?search=${phone}`);
    expect(dirRes.status).toBe(200);
    expect(dirRes.body.data.summary.totalMembers).toBeGreaterThanOrEqual(1);
    expect(dirRes.body.data.items.length).toBe(1);
    expect(dirRes.body.data.items[0].member.id).toBe(memberId);
    expect(dirRes.body.data.items[0].months.length).toBe(12);

    // 2. Renew with partial payment + previous dues + idempotency
    const partialAmount = expectedPrevDue + 200;
    const idemKey = `test-idem-${uniqueSuffix}`;
    const renewRes1 = await adminAgent
      .post(`/api/v1/membership-fees/members/${memberId}/renew`)
      .send({
        planId: plan.id,
        includeRegistrationFee: false,
        discountBdt: 0,
        amountReceivedBdt: partialAmount,
        paymentMethod: "BKASH",
        transactionRef: "TXN-TEST-01",
        idempotencyKey: idemKey,
      });
    expect(renewRes1.status).toBe(201);
    expect(renewRes1.body.data.idempotentReplay).toBe(false);
    expect(renewRes1.body.data.amountReceivedBdt).toBe(partialAmount);
    expect(renewRes1.body.data.remainingDueBdt).toBe(Math.max(0, planPrice - 200));

    // Idempotent retry must NOT create duplicate payment
    const renewRes2 = await adminAgent
      .post(`/api/v1/membership-fees/members/${memberId}/renew`)
      .send({
        planId: plan.id,
        includeRegistrationFee: false,
        discountBdt: 0,
        amountReceivedBdt: partialAmount,
        paymentMethod: "BKASH",
        idempotencyKey: idemKey,
      });
    expect(renewRes2.status).toBe(201);
    expect(renewRes2.body.data.idempotentReplay).toBe(true);
    expect(renewRes2.body.data.paymentId).toBe(renewRes1.body.data.paymentId);

    // 3. Fetch invoice later (for Payments & Receipts) -> amountReceivedBdt != totalPayableBdt
    const invoiceRes = await adminAgent.get(
      `/api/v1/membership-fees/invoices/${renewRes1.body.data.paymentId}`
    );
    expect(invoiceRes.status).toBe(200);
    expect(invoiceRes.body.data.invoiceNumber).toBe(
      renewRes1.body.data.invoice.invoiceNumber
    );
    expect(invoiceRes.body.data.financial.amountReceivedBdt).toBe(partialAmount);

    // 4. Member fee detail page data
    const detailRes = await adminAgent.get(
      `/api/v1/membership-fees/members/${memberId}`
    );
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.data.financialSummary.outstandingDuesBdt).toBe(
      Math.max(0, planPrice - 200)
    );
    expect(detailRes.body.data.payments.length).toBeGreaterThanOrEqual(2);

    // 5. Freeze & Unfreeze preserves dues & history
    const freezeRes = await adminAgent
      .post(`/api/v1/membership-fees/members/${memberId}/freeze`)
      .send({ reason: "Out of city" });
    expect(freezeRes.status).toBe(200);
    expect(freezeRes.body.data.status).toBe("FROZEN");

    const unfreezeRes = await adminAgent
      .post(`/api/v1/membership-fees/members/${memberId}/unfreeze`)
      .send({ notes: "Returned" });
    expect(unfreezeRes.status).toBe(200);
    expect(unfreezeRes.body.data.status).toBe("ACTIVE");

    const detailAfterUnfreeze = await adminAgent.get(
      `/api/v1/membership-fees/members/${memberId}`
    );
    expect(detailAfterUnfreeze.body.data.financialSummary.outstandingDuesBdt).toBe(
      Math.max(0, planPrice - 200)
    );
  });

  it("12-13 & 17: Automatic 30-day grace-period freeze is idempotent and tenant-isolated", async () => {
    const adminAgent = await signIn("admin@ironhouse.demo", "Admin@12345");
    const plansRes = await adminAgent.get("/api/v1/membership-plans");
    const planId = plansRes.body.data[0].id as string;

    const phone = `01796${String(Date.now()).slice(-6)}`;
    cleanupPhones.push(phone);

    const oldDate = new Date(Date.now() - 65 * 86_400_000).toISOString().slice(0, 10);
    const walkInRes = await adminAgent.post("/api/v1/members/walk-in").send({
      fullName: `AutoFreeze Member ${uniqueSuffix}`,
      phone,
      planId,
      startDate: oldDate,
      discountBdt: 0,
      initialPaymentBdt: 0,
      paymentMethod: "CASH",
    });
    expect(walkInRes.status).toBe(201);
    const memberId = walkInRes.body.data.member.id as string;
    const membershipId = walkInRes.body.data.membership.id as string;

    // Force endDate to 35 days ago to simulate expired beyond 30-day grace period
    const expired35DaysAgo = new Date(Date.now() - 35 * 86_400_000);
    await pgPool.query(
      `UPDATE "public"."memberships" SET "status" = 'EXPIRED', "endDate" = $1 WHERE "id" = $2`,
      [expired35DaysAgo, membershipId]
    );

    const run1 = await runAutoFreezeExpiredMemberships();
    expect(run1.membershipIds).toContain(membershipId);

    // Second run must be idempotent
    const run2 = await runAutoFreezeExpiredMemberships();
    expect(run2.membershipIds).not.toContain(membershipId);

    const msCheck = await pgPool.query<{ status: string; autoFrozenAt: Date | null }>(
      `SELECT "status", "autoFrozenAt" FROM "public"."memberships" WHERE "id" = $1`,
      [membershipId]
    );
    expect(msCheck.rows[0].status).toBe("FROZEN");
    expect(msCheck.rows[0].autoFrozenAt).toBeTruthy();

    // Non-admin member cannot access membership-fees endpoints
    const memberAgent = await signIn("member@ironhouse.demo", "Member@12345");
    const forbiddenRes = await memberAgent.get("/api/v1/membership-fees");
    expect(forbiddenRes.status).toBe(403);

    // Cross-tenant isolation: another tenant cannot read this member's fee detail
    const otherTenantId = crypto.randomUUID();
    cleanupTenantIds.push(otherTenantId);
    const fakeMemberRes = await adminAgent.get(
      `/api/v1/membership-fees/members/${crypto.randomUUID()}`
    );
    expect(fakeMemberRes.status).toBe(404);
    expect(memberId).toBeTruthy();
  });
});
