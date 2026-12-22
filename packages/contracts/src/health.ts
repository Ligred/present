import { z } from "zod";

export const healthResponseSchema = z.strictObject({ status: z.literal("ok") });

export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** Body of the 503 that GET /api/health/db answers when the database cannot be reached. */
export const databaseUnavailableSchema = z.strictObject({
  code: z.literal("DATABASE_UNAVAILABLE"),
  message: z.string(),
});

export type DatabaseUnavailable = z.infer<typeof databaseUnavailableSchema>;
