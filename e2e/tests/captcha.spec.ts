import { expect, test } from "@playwright/test";
import { seeded } from "./account.js";
import { homeTitle } from "./home-title.js";
import { button, expectNoViolations, picture } from "./people.js";

// so that a request for the script reaches the test
test.use({
  locale: "uk-UA",
  storageState: { cookies: [], origins: [] },
  serviceWorkers: "block",
});

const script = "https://challenges.cloudflare.com/**";

test("a check that did not load says so, and works without a reload (#29)", async ({ page }) => {
  await page.route(script, (route) => route.abort());
  await page.goto("/welcome");
  await button(page, "Увійти з поштою").click();
  await page.getByLabel("Пошта").fill(seeded.email);
  await page.getByLabel("Пароль").fill(seeded.password);
  await expect(page.getByRole("alert")).toContainText("Перевірка не завантажилась.");
  await expect(button(page, "Увійти")).toBeDisabled();
  await expectNoViolations(page);
  await picture(page, "sign-in-no-check");

  await button(page, "Спробувати ще раз").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.unroute(script);
  await button(page, "Спробувати ще раз").click();
  await button(page, "Увійти").click();
  await expect(page.getByRole("heading", { level: 1, name: homeTitle.uk })).toBeVisible();
});

test("a check that did not load is asked for again with the connection (#29)", async ({ page }) => {
  await page.route(script, (route) => route.abort());
  await page.goto("/welcome");
  await button(page, "Увійти з поштою").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.unroute(script);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(button(page, "Увійти")).toBeEnabled();
});
