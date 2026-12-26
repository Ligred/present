import { z } from "zod";
import { birthdaySchema } from "./me.js";
import { idSchema, nameSchema } from "./text.js";

export const groupNameMaxLength = 120;

export const groupRoleSchema = z.enum(["owner", "admin", "member"]);

export const createGroupSchema = z.strictObject({
  name: nameSchema(groupNameMaxLength),
  emoji: nameSchema(16),
});

export const updateGroupSchema = createGroupSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0);

export const updateMemberSchema = z.strictObject({ role: z.enum(["admin", "member"]) });

export const transferGroupSchema = z.strictObject({ userId: idSchema });

const groupFields = { id: z.uuid(), name: z.string(), emoji: z.string() };

/** A group as one of its members sees it in a list. */
export const groupSummarySchema = z.strictObject({
  ...groupFields,
  role: groupRoleSchema,
  memberCount: z.int(),
});

/** What connections see of each other (FR-016 allows them the birthday). */
const personFields = {
  userId: z.uuid(),
  displayName: z.string(),
  avatarUrl: z.url().nullable(),
  isGuest: z.boolean(),
  birthday: birthdaySchema.nullable(),
};

export const groupSchema = z.strictObject({
  ...groupFields,
  role: groupRoleSchema,
  members: z.array(z.strictObject({ ...personFields, role: groupRoleSchema })),
});

export const personSchema = z.strictObject({
  ...personFields,
  groups: z.array(z.strictObject(groupFields)),
});

export type CreateGroup = z.infer<typeof createGroupSchema>;
export type UpdateGroup = z.infer<typeof updateGroupSchema>;
export type GroupSummary = z.infer<typeof groupSummarySchema>;
export type Group = z.infer<typeof groupSchema>;
export type Person = z.infer<typeof personSchema>;
