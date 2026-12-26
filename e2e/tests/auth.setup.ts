import { expect, test as setup } from "@playwright/test";
import { seeded, signIn } from "./account.js";
import { homeTitle } from "./home-title.js";

setup.use({ locale: "uk-UA" });

setup("sign in once for the signed-in tests", async ({ page }) => {
  await page.goto("/");
  await signIn(page, seeded.email, seeded.password);
  await expect(page.getByRole("heading", { level: 1, name: homeTitle.uk })).toBeVisible();
  await page.context().storageState({ path: "e2e/test-results/signed-in.json" });
});
