// Writes .env for the local stack, once `supabase start` has run. Nothing in it opens anything
// but this computer's own database; an .env that exists already is left alone.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const file = ".env";
if (existsSync(file)) {
  console.log(".env is there already, so it was not changed.");
  process.exit(0);
}

const status = JSON.parse(
  execFileSync("supabase", ["status", "-o", "json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
);
const values = {
  DATABASE_URL: status.DB_URL,
  SUPABASE_URL: status.API_URL,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  VITE_SUPABASE_URL: status.API_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  // Cloudflare's published test key, which always passes
  VITE_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  APP_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  CRON_SECRET: randomBytes(16).toString("hex"),
};
const lines = Object.entries(values).map(([name, value]) => `${name}=${value}\n`);
writeFileSync(file, lines.join(""), { mode: 0o600 });
console.log("Wrote .env for the local stack.");
