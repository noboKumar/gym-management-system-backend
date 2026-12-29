import crypto from "node:crypto";
import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { db, pgPool } from "../../config/database.js";

const VALID_QR_TOKEN_REGEX = /^ihf_qr_[A-Za-z0-9_-]{16,}$/;

function generateOpaqueQrToken(): string {
  // Opaque token with zero PII encoded
  return `ihf_qr_${generateOpaqueToken(24)}`;
}

export async function ensurePermanentMemberCard(
  tenantId: string,
  memberId: string,
  memberCode: string
) {
  const existing = await db.orm.public.MembershipCard.where({
    memberId,
    tenantId,
  }).first();
  if (existing) {
    return existing;
  }

  return db.orm.public.MembershipCard.create({
    tenantId,
    memberId,
    cardNumber: `CARD-${memberCode}`,
    qrToken: generateOpaqueQrToken(),
    status: "ACTIVE",
  });
}

export async function ensureAllApprovedMembersHaveCards(scopedTenantId?: string) {
  const params: unknown[] = [];
  const tenantClause = scopedTenantId ? `AND m."tenantId" = $1` : "";
  if (scopedTenantId) params.push(scopedTenantId);

  const membersRes = await pgPool.query<{
    id: string;
    tenantId: string;
    memberCode: string;
    cardId: string | null;
    qrToken: string | null;
  }>(
    `
    SELECT m."id", m."tenantId", m."memberCode", mc."id" AS "cardId", mc."qrToken"
    FROM "public"."members" m
    LEFT JOIN "public"."membership_cards" mc ON mc."memberId" = m."id"
    WHERE m."approvalStatus" = 'APPROVED'
      AND m."deletedAt" IS NULL
      ${tenantClause}
    `,
    params
  );

  let processed = 0;
  let alreadyValid = 0;
  let created = 0;
  let updated = 0;
  let failed = 0;

  for (const row of membersRes.rows) {
    processed += 1;
    try {
      if (!row.cardId) {
        await pgPool.query(
          `INSERT INTO "public"."membership_cards" (
             "id", "tenantId", "memberId", "cardNumber", "qrToken", "status", "issuedAt", "createdAt", "updatedAt"
           ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', NOW(), NOW(), NOW())
           ON CONFLICT ("memberId") DO NOTHING`,
          [
            crypto.randomUUID(),
            row.tenantId,
            row.id,
            `CARD-${row.memberCode}`,
            generateOpaqueQrToken(),
          ]
        );
        created += 1;
      } else if (!row.qrToken || !VALID_QR_TOKEN_REGEX.test(row.qrToken)) {
        await pgPool.query(
          `UPDATE "public"."membership_cards"
           SET "qrToken" = $1, "rotatedAt" = NOW(), "updatedAt" = NOW()
           WHERE "id" = $2`,
          [generateOpaqueQrToken(), row.cardId]
        );
        updated += 1;
      } else {
        alreadyValid += 1;
      }
    } catch {
      failed += 1;
    }
  }

  return { processed, alreadyValid, created, updated, failed };
}

async function formatCardWithBranding(tenantId: string, card: {
  id: string;
  cardNumber: string;
  qrToken: string;
  status: string;
  issuedAt: Date;
  rotatedAt: Date | null;
  revokedAt: Date | null;
  memberId: string;
}) {
  const [member, settings, memberships] = await Promise.all([
    db.orm.public.Member.where({ id: card.memberId, tenantId }).first(),
    db.orm.public.GymSettings.where({ tenantId }).first(),
    db.orm.public.Membership.where({ tenantId, memberId: card.memberId })
      .include("plan")
      .all(),
  ]);

  const currentMembership =
    memberships.sort((a, b) => b.endDate.getTime() - a.endDate.getTime())[0] ?? null;

  return {
    id: card.id,
    cardNumber: card.cardNumber,
    qrToken: card.qrToken,
    status: card.status,
    issuedAt: card.issuedAt,
    rotatedAt: card.rotatedAt,
    revokedAt: card.revokedAt,
    member: member
      ? {
          id: member.id,
          memberCode: member.memberCode,
          fullName: member.fullName,
          phone: member.phone,
          email: member.email,
          photoUrl: member.photoUrl,
          status: member.status,
          approvalStatus: member.approvalStatus,
        }
      : null,
    currentMembership: currentMembership
      ? {
          id: currentMembership.id,
          endDate: currentMembership.endDate,
          status: currentMembership.status,
          dueAmountBdt: currentMembership.dueAmountBdt,
          plan: currentMembership.plan
            ? { name: currentMembership.plan.name }
            : undefined,
        }
      : null,
    branding: settings
      ? {
          gymName: settings.gymName,
          logoUrl: settings.logoUrl,
          tagline: settings.tagline,
          address: settings.address,
          phone: settings.phone,
        }
      : null,
  };
}

export async function listCards(tenantId: string) {
  const cards = await db.orm.public.MembershipCard.where({ tenantId }).all();
  return Promise.all(cards.map((c) => formatCardWithBranding(tenantId, c)));
}

export async function getMyCard(tenantId: string, userId: string) {
  const member = await db.orm.public.Member.where({ userId, tenantId }).first();
  if (!member || member.deletedAt !== null) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Member profile not found");
  }

  if (member.approvalStatus !== "APPROVED") {
    throw new AppError(
      403,
      ERROR_CODES.FORBIDDEN,
      "Official membership card is only available after admin approval"
    );
  }

  let card = await db.orm.public.MembershipCard.where({ memberId: member.id, tenantId }).first();
  if (!card) {
    card = await db.orm.public.MembershipCard.create({
      tenantId,
      memberId: member.id,
      cardNumber: `CARD-${member.memberCode}`,
      qrToken: generateOpaqueQrToken(),
      status: "ACTIVE",
    });
  }

  return formatCardWithBranding(tenantId, card);
}

export async function generateCards(
  tenantId: string,
  actorId: string,
  memberIds: string[],
  ipAddress?: string | null
) {
  const results = [];
  for (const memberId of memberIds) {
    const member = await db.orm.public.Member.where({ id: memberId, tenantId }).first();
    if (!member || member.deletedAt !== null) continue;

    let card = await db.orm.public.MembershipCard.where({ memberId: member.id, tenantId }).first();
    if (!card) {
      card = await db.orm.public.MembershipCard.create({
        tenantId,
        memberId: member.id,
        cardNumber: `CARD-${member.memberCode}`,
        qrToken: generateOpaqueQrToken(),
        status: "ACTIVE",
      });

      await recordAuditLog({
        tenantId,
        actorId,
        action: "MEMBERSHIP_CARD_ISSUED",
        entityType: "MembershipCard",
        entityId: card.id,
        metadata: { memberId: member.id },
        ipAddress,
      });
    }
    results.push(await formatCardWithBranding(tenantId, card));
  }
  return results;
}

export async function rotateCardToken(
  tenantId: string,
  actorId: string,
  memberId: string,
  ipAddress?: string | null
) {
  const card = await db.orm.public.MembershipCard.where({ memberId, tenantId }).first();
  if (!card) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership card not found");
  }

  const updated = await db.orm.public.MembershipCard.where({ id: card.id }).updateFirst({
    qrToken: generateOpaqueQrToken(),
    status: "ACTIVE",
    rotatedAt: new Date(),
    revokedAt: null,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBERSHIP_CARD_ROTATED",
    entityType: "MembershipCard",
    entityId: card.id,
    metadata: { memberId },
    ipAddress,
  });

  return formatCardWithBranding(tenantId, updated!);
}

export async function revokeCard(
  tenantId: string,
  actorId: string,
  memberId: string,
  ipAddress?: string | null
) {
  const card = await db.orm.public.MembershipCard.where({ memberId, tenantId }).first();
  if (!card) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Membership card not found");
  }

  const updated = await db.orm.public.MembershipCard.where({ id: card.id }).updateFirst({
    status: "REVOKED",
    revokedAt: new Date(),
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "MEMBERSHIP_CARD_REVOKED",
    entityType: "MembershipCard",
    entityId: card.id,
    metadata: { memberId },
    ipAddress,
  });

  return formatCardWithBranding(tenantId, updated!);
}
