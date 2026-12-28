import { AppError } from "../../common/errors/app-error.js";
import { ERROR_CODES } from "../../common/errors/error-codes.js";
import type { TerminalStatus } from "../../common/types/domain.js";
import { recordAuditLog } from "../../common/utils/audit.js";
import { generateOpaqueToken, hashToken } from "../../common/utils/crypto.js";
import { db } from "../../config/database.js";

export async function listTerminals(tenantId: string) {
  const terminals = await db.orm.public.ScannerTerminal.where({ tenantId }).all();
  return terminals.map((t) => ({
    id: t.id,
    tenantId: t.tenantId,
    name: t.name,
    location: t.location,
    status: t.status,
    lastSeenAt: t.lastSeenAt,
    createdAt: t.createdAt,
  }));
}

export async function createTerminal(
  tenantId: string,
  actorId: string,
  input: { name: string; location: string },
  ipAddress?: string | null
) {
  const existing = await db.orm.public.ScannerTerminal.where({
    tenantId,
    name: input.name,
  }).first();
  if (existing) {
    throw new AppError(409, ERROR_CODES.CONFLICT, "Scanner terminal name already exists");
  }

  const rawKey = `ihf_term_${generateOpaqueToken(24)}`;
  const terminalKeyHash = hashToken(rawKey);

  const created = await db.orm.public.ScannerTerminal.create({
    tenantId,
    name: input.name,
    location: input.location,
    terminalKeyHash,
    status: "ENABLED",
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: "SCANNER_TERMINAL_CREATED",
    entityType: "ScannerTerminal",
    entityId: created.id,
    ipAddress,
  });

  return {
    terminal: {
      id: created.id,
      tenantId: created.tenantId,
      name: created.name,
      location: created.location,
      status: created.status,
      createdAt: created.createdAt,
    },
    terminalKey: rawKey,
  };
}

export async function updateTerminalStatus(
  tenantId: string,
  actorId: string,
  terminalId: string,
  status: TerminalStatus,
  ipAddress?: string | null
) {
  const terminal = await db.orm.public.ScannerTerminal.where({
    id: terminalId,
    tenantId,
  }).first();
  if (!terminal) {
    throw new AppError(404, ERROR_CODES.NOT_FOUND, "Scanner terminal not found");
  }

  const updated = await db.orm.public.ScannerTerminal.where({ id: terminalId }).updateFirst({
    status,
  });

  await recordAuditLog({
    tenantId,
    actorId,
    action: `SCANNER_TERMINAL_${status}`,
    entityType: "ScannerTerminal",
    entityId: terminalId,
    ipAddress,
  });

  return {
    id: updated!.id,
    tenantId: updated!.tenantId,
    name: updated!.name,
    location: updated!.location,
    status: updated!.status,
    lastSeenAt: updated!.lastSeenAt,
  };
}

export async function verifyTerminalKey(rawKey: string) {
  const terminalKeyHash = hashToken(rawKey);
  const terminal = await db.orm.public.ScannerTerminal.where({ terminalKeyHash }).first();
  if (!terminal) {
    throw new AppError(401, ERROR_CODES.UNAUTHORIZED, "Invalid scanner terminal key");
  }
  if (terminal.status !== "ENABLED") {
    throw new AppError(403, ERROR_CODES.FORBIDDEN, `Scanner terminal is ${terminal.status.toLowerCase()}`);
  }
  await db.orm.public.ScannerTerminal.where({ id: terminal.id }).updateFirst({
    lastSeenAt: new Date(),
  });
  return terminal;
}
