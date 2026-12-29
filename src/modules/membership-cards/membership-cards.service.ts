import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { generateOpaqueToken } from "../../common/utils/crypto.js";
import { db } from "../../config/database.js";

function generateOpaqueQrToken(): string {
  // Opaque token with zero PII encoded
  return `ihf_qr_${generateOpaqueToken(24)}`;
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
