import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../node_modules/.bin/supabase", import.meta.url));

/** Addresses and browser key of the running local stack (`supabase start`). */
export function localSupabase() {
  const output = execFileSync(cli, ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output) as Record<string, string>;
  const read = (name: string) => {
    const value = status[name];
    if (!value) throw new Error(`supabase status has no ${name}`);
    return value;
  };

  return {
    url: read("API_URL"),
    publishableKey: read("PUBLISHABLE_KEY"),
    secretKey: read("SECRET_KEY"),
    databaseUrl: read("DB_URL"),
    mailUrl: read("MAILPIT_URL"),
  };
}
