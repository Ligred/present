import { z } from "zod";

export const cardFields = { displayName: z.string(), avatarUrl: z.url().nullable() };

/** A person as they appear beside something that is theirs. */
export const personCardSchema = z.strictObject({ userId: z.uuid(), ...cardFields });

/** A group as it is named to someone who is in it. */
export const groupCardSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  emoji: z.string(),
});

export type PersonCard = z.infer<typeof personCardSchema>;
