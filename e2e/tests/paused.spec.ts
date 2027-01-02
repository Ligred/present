import { expect, test, type Page } from "@playwright/test";
import { homeTitle } from "./home-title.js";
import {
  button,
  dialog,
  editProfile,
  expectNoViolations,
  heading,
  picture,
  signUp,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

const waking = (page: Page) => heading(page, "Прокидаємось");
const home = (page: Page) => page.getByRole("heading", { level: 1, name: homeTitle.uk });

/** The API as it is while the database behind it is paused; returns how to wake it. */
async function sleep(page: Page) {
  const all = "**/api/**";
  await page.route(all, (route) =>
    route.fulfill({
      status: 503,
      json: { code: "DATABASE_UNAVAILABLE", message: "Database is unavailable" },
    }),
  );
  return () => page.unroute(all);
}

/** The sign-in server of a paused project: an answer of its own instead of the usual ones. */
async function sleepSignIn(page: Page, path: string) {
  const all = `**/auth/v1/${path}`;
  await page.route(all, (route) =>
    route.fulfill({
      status: 540,
      headers: { "access-control-allow-origin": "*" },
      body: "Project paused",
    }),
  );
  return () => page.unroute(all);
}

test("the app says that it is waking up, and goes on by itself", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await expect(home(page)).toBeVisible();

  const wake = await sleep(page);
  await page.reload();
  await expect(waking(page)).toBeVisible();
  await expect(page.getByText("Сервер спав. Зачекай кілька секунд.")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "waking");

  await wake();
  await expect(home(page)).toBeVisible();
  await expect(waking(page)).toHaveCount(0);
});

test("what was being typed is still there afterwards", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await editProfile(page);
  await page.getByLabel("Ім’я", { exact: true }).fill("Оля Коваль");

  const wake = await sleep(page);
  // the screens are read again when the person comes back to the app
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(waking(page)).toBeVisible();
  await wake();
  await expect(waking(page)).toHaveCount(0);
  await expect(page.getByLabel("Ім’я", { exact: true })).toHaveValue("Оля Коваль");
});

test("an invite opens by itself once the server is awake", async ({ page, browser }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await button(page, "Створити групу").click();
  await page.getByLabel("Назва").fill("Сім’я");
  await page.getByRole("radio", { name: "Дім" }).check();
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await expect(heading(page, "🏡 Сім’я")).toBeVisible();

  // a group's settings are kept as they were being changed
  await button(page, "Налаштування групи").click();
  await button(page, "Назва й значок").click();
  await page.getByLabel("Назва", { exact: true }).fill("Родина");
  const wakeOwner = await sleep(page);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect(waking(page)).toBeVisible();
  await wakeOwner();
  await expect(waking(page)).toHaveCount(0);
  await expect(page.getByLabel("Назва", { exact: true })).toHaveValue("Родина");
  await button(page, "Закрити").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Відкинути" }).click();
  await expect(dialog(page)).toHaveCount(0);

  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const guest = await visitor(browser);
  const wake = await sleep(guest);
  await guest.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  await expect(guest.getByRole("alert")).toContainText("Сервер прокидається.");
  await wake();
  await expect(guest.getByText(/Сім’я/)).toBeVisible();
});

test("signing in says so too, and works once it is awake", async ({ page }) => {
  const wake = await sleepSignIn(page, "token**");
  await page.goto("/");
  await button(page, "Увійти з поштою").click();
  await page.getByLabel("Пошта").fill("alice@example.test");
  await page.getByLabel("Пароль").fill("local-test-password");
  await button(page, "Увійти").click();
  await expect(page.getByRole("alert")).toHaveText(
    "Сервер прокидається. Зачекай кілька секунд і спробуй ще раз.",
  );
  await expectNoViolations(page);

  await wake();
  await button(page, "Увійти").click();
  await expect(home(page)).toBeVisible();
});

test("a session that cannot be renewed meanwhile is not lost", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await expect(home(page)).toBeVisible();
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter((name) => name.startsWith("sb-"))) {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null") as object;
      localStorage.setItem(key, JSON.stringify({ ...stored, expires_at: 1 }));
    }
  });

  const wake = await sleepSignIn(page, "token**");
  await page.reload();
  await expect(waking(page)).toBeVisible({ timeout: 15_000 });
  await wake();
  await expect(home(page)).toBeVisible({ timeout: 40_000 });
});
