import { z } from "zod";
import { cardFields } from "./cards.js";
import { displayNameMaxLength } from "./me.js";
import { nameSchema } from "./text.js";

export const createInviteSchema = z.strictObject({
  expiresInDays: z.int().min(1).max(30).default(7),
  maxUses: z.int().min(1).max(100).nullable().default(null),
});

export const inviteSchema = z.strictObject({
  id: z.uuid(),
  createdBy: z.uuid(),
  expiresAt: z.iso.datetime(),
  maxUses: z.int().nullable(),
  uses: z.int(),
});

/** The token is shown only here: the server keeps just its hash (FR-006). */
export const createdInviteSchema = inviteSchema.extend({ token: z.string() });

const token = z.string().min(1).max(200);

export const inviteTokenSchema = z.strictObject({ token });
/** What a link tells whoever holds it, signed in or not. */
export const invitePreviewSchema = z.strictObject({
  groupName: z.string(),
  /** Null once that account is gone or has left the group. */
  inviter: z.strictObject(cardFields).nullable(),
  /** Only for someone who is in the group already. */
  groupId: z.uuid().optional(),
});

/** `name` is what a guest types; a registered person keeps their own. */
export const acceptInviteSchema = z.strictObject({
  token,
  name: nameSchema(displayNameMaxLength).optional(),
});

export type CreateInvite = z.infer<typeof createInviteSchema>;
export type Invite = z.infer<typeof inviteSchema>;
export type CreatedInvite = z.infer<typeof createdInviteSchema>;
export type InvitePreview = z.infer<typeof invitePreviewSchema>;
export type AcceptInvite = z.infer<typeof acceptInviteSchema>;
