import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../node_modules/.bin/supabase", import.meta.url));

/** Address and browser key of the running local stack (`supabase start`). */
export function localSupabase(): { url: string; publishableKey: string } {
  const output = execFileSync(cli, ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  const status = JSON.parse(output) as { API_URL: string; PUBLISHABLE_KEY: string };

  return { url: status.API_URL, publishableKey: status.PUBLISHABLE_KEY };
}
