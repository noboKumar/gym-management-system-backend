import { z } from "zod";

export const generateCardsSchema = z.object({
  memberIds: z.array(z.string().uuid()).min(1).max(200),
});

export const memberIdParamSchema = z.object({
  memberId: z.string().uuid("Invalid member ID"),
});
