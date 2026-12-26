import { z } from "zod";

export const cardFields = { displayName: z.string(), avatarUrl: z.url().nullable() };

/** A person as they appear beside something that is theirs. */
export const personCardSchema = z.strictObject({ userId: z.uuid(), ...cardFields });

export type PersonCard = z.infer<typeof personCardSchema>;
