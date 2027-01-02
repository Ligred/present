import { expect, test as setup } from "@playwright/test";
import { english, seeded, signIn } from "./account.js";
import { homeTitle } from "./home-title.js";

setup.use({ locale: "uk-UA" });

setup("sign in once for the signed-in tests", async ({ page }) => {
  await page.goto("/");
  await signIn(page, seeded.email, seeded.password);
  await expect(page.getByRole("heading", { level: 1, name: homeTitle.uk })).toBeVisible();
  await page.context().storageState({ path: "e2e/test-results/signed-in.json" });
});

setup("sign in once for the signed-in tests in English", async ({ browser }) => {
  // the first request makes the profile, in the language of the app
  const page = await (await browser.newContext({ locale: "en-US" })).newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email").fill(english.email);
  await page.getByLabel("Password").fill(seeded.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: homeTitle.en })).toBeVisible();
  await page.context().storageState({ path: english.state });
});
