// The fallback is the fixed, public default of the local Supabase stack.
export const databaseUrl =
  process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
