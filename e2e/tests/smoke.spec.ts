import { expect, test } from "@playwright/test";
import { localSupabase } from "./local-supabase.js";

// Placeholders until the first user journeys (T005, T006).
test("the web app opens", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "present" })).toBeVisible();
});

test("a seeded user can sign in to the local Supabase", async ({ request }) => {
  const { url, publishableKey } = localSupabase();

  const response = await request.post(`${url}/auth/v1/token?grant_type=password`, {
    headers: { apikey: publishableKey },
    data: {
      email: "alice@example.test",
      password: "local-test-password",
      gotrue_meta_security: { captcha_token: "XXXX.DUMMY.TOKEN.XXXX" },
    },
  });

  expect(response.status()).toBe(200);
});
