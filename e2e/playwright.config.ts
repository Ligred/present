import { defineConfig, devices } from "@playwright/test";
import { localSupabase } from "./tests/local-supabase.js";

const baseURL = "http://localhost:4173";
const apiPort = "3199";
const supabase = localSupabase();
const web = {
  API_PORT: apiPort,
  VITE_SUPABASE_URL: supabase.url,
  VITE_SUPABASE_PUBLISHABLE_KEY: supabase.publishableKey,
  // Cloudflare's published always-pass test site key
  VITE_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
};
const wide = /\.desktop\.spec\.ts$/;
const storageState = "e2e/test-results/signed-in.json";

export default defineConfig({
  testDir: "./tests",
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL,
    trace: "on-first-retry",
    // a text that is still fading in has too little contrast for axe; motion.spec has the motion
    contextOptions: { reducedMotion: "reduce" },
  },
  projects: [
    { name: "setup", testMatch: /\.setup\.ts$/ },
    {
      name: "mobile",
      testIgnore: wide,
      dependencies: ["setup"],
      use: {
        ...devices["Pixel 7"],
        viewport: { width: 390, height: 844 },
        storageState,
      },
    },
    {
      name: "desktop",
      testMatch: wide,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1280, height: 800 },
        storageState,
      },
    },
  ],
  // needs `supabase start` and `vp run api#db:migrate`
  webServer: [
    {
      command: "vp run api#build && node apps/api/dist/main.mjs",
      cwd: "..",
      url: `http://localhost:${apiPort}/api/health`,
      env: {
        PORT: apiPort,
        SUPABASE_URL: supabase.url,
        SUPABASE_SECRET_KEY: supabase.secretKey,
        DATABASE_URL: supabase.databaseUrl,
        // seals share links on the throwaway local database
        APP_ENCRYPTION_KEY: Buffer.alloc(32, "local").toString("base64"),
        // believes the address that a visitor of a test comes from, as on Vercel
        VERCEL: "1",
      },
      reuseExistingServer: false,
    },
    {
      command: "vp run web#build && vp run web#preview --port 4173 --strictPort",
      cwd: "..",
      url: baseURL,
      env: web,
      reuseExistingServer: false,
    },
    // the same app with Google switched on, for google.spec
    {
      command:
        "vp run web#build --outDir dist-google && vp run web#preview --outDir dist-google --port 4174 --strictPort --bypass-lock",
      cwd: "..",
      url: "http://localhost:4174",
      env: { ...web, VITE_GOOGLE_SIGN_IN: "true" },
      reuseExistingServer: false,
    },
  ],
});
