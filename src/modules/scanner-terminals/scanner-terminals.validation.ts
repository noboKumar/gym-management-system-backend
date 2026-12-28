import { z } from "zod";

export const createTerminalSchema = z.object({
  name: z.string().trim().min(2).max(100),
  location: z.string().trim().min(2).max(150),
});

export const updateTerminalStatusSchema = z.object({
  status: z.enum(["ENABLED", "DISABLED", "REVOKED"]),
});

export const terminalIdParamSchema = z.object({
  id: z.string().uuid("Invalid terminal ID"),
});
