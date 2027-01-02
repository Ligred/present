import { expect, test } from "@playwright/test";
import {
  button,
  dialog,
  expectNoViolations,
  expectTold,
  heading,
  picture,
  signUp,
  toasts,
} from "./people.js";

// so that a test, and not the service worker, answers instead of the API
test.use({
  locale: "uk-UA",
  storageState: { cookies: [], origins: [] },
  serviceWorkers: "block",
});

const me = /\/api\/me$/;

test("what fails to be saved or deleted says so, and nothing is lost (T053, FR-012)", async ({
  page,
}) => {
  const name = `${"Найдовша".repeat(9)} кінець`;
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/profile");
  await page.route(me, (route) =>
    route.request().method() === "GET" ? route.continue() : route.abort(),
  );
  await page.getByLabel("Ім’я").fill(name);
  await button(page, "Зберегти").click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(toasts(page)).toHaveCount(0);
  await expect(page.getByLabel("Ім’я")).toHaveValue(name);

  await button(page, "Видалити акаунт").click();
  await page.getByLabel("Напиши «видалити», щоб підтвердити").fill("видалити");
  await button(page, "Видалити назавжди").click();
  await expect(dialog(page).getByRole("alert")).toHaveText("Щось пішло не так. Спробуй ще раз.");
  // still signed in, and the same press can be tried again
  await expect(button(page, "Видалити назавжди")).toBeEnabled();
  await expectNoViolations(page);
  await picture(page, "settings-delete-failed");

  await page.unroute(me);
  await page.reload();
  await expect(page.getByLabel("Ім’я")).toHaveValue("Оля");
  await page.getByLabel("Ім’я").fill(name);
  await button(page, "Зберегти").click();
  await expectTold(page, "Збережено");
  await page.getByRole("radio", { name: "English" }).check();
  await expect(heading(page, "Profile")).toBeVisible();
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(fits).toBe(true);
  await expectNoViolations(page);
  await picture(page, "settings-long-english");

  // the word to type is in the language that was chosen
  await button(page, "Delete account").click();
  const final = button(page, "Delete for good");
  await page.getByLabel(/Type “delete”/).fill("видалити");
  await expect(final).toBeDisabled();
  await page.getByLabel(/Type “delete”/).fill("delete");
  await final.click();
  await expect(page).toHaveURL(/\/welcome/);
});
