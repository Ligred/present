import { expect, test, type Page, type Request } from "@playwright/test";
import { newEmail } from "./account.js";
import { button, dialog, expectNoViolations, heading, picture, signUp, visitor } from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

/** Presses the button of a form whose name is two spaces: the field refuses, and nothing is sent. */
async function expectRefused(page: Page, label: string, submit: string) {
  const name = page.getByLabel(label, { exact: true });
  await name.fill("  ");
  let sent = 0;
  const count = (request: Request) => {
    if (request.method() !== "GET" && /\/(api|auth\/v1)\//.test(request.url())) sent += 1;
  };
  page.on("request", count);
  await button(page, submit).click();
  await expect(name).toBeFocused();
  expect(await name.evaluate((input: HTMLInputElement) => input.validity.patternMismatch)).toBe(
    true,
  );
  page.off("request", count);
  expect(sent).toBe(0);
}

test("a name of only spaces does not pass any form (#38)", async ({ page, browser }) => {
  await page.goto("/welcome");
  await button(page, "Увійти поштою").click();
  await button(page, "Створити акаунт").click();
  await page.getByLabel("Пошта").fill(newEmail());
  await page.getByLabel("Пароль").fill("a-password-123");
  await expectRefused(page, "Ім’я", "Зареєструватися");

  await page.goto("/welcome");
  await signUp(page, "Оля");
  await page.goto("/people");
  await button(page, "Нова група").click();
  await expectRefused(page, "Назва", "Створити групу");
  await page.getByLabel("Назва").fill("Сім’я");
  await button(page, "Створити групу").click();
  await expect(heading(page, "🏡 Сім’я")).toBeVisible();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const link = await dialog(page).getByLabel("Посилання").inputValue();
  await page.goto("/profile");
  await expectRefused(page, "Ім’я", "Зберегти");

  const guest = await visitor(browser);
  await guest.goto(link);
  await button(guest, "Продовжити як гість").click();
  await expect(button(guest, "Приєднатися")).toBeEnabled();
  await expectRefused(guest, "Ім’я", "Приєднатися");
});

test("an account without a name is asked for one on Home (#38)", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.route("**/api/me", async (route) => {
    // a request of the page before is given up in the middle
    const response = await route.fetch();
    const me = await response.json().catch(() => undefined);
    if (me) await route.fulfill({ response, json: { ...me, displayName: "" } });
    else await route.abort();
  });
  await page.goto("/");
  await expect(page.getByText("у профілі немає імені", { exact: false })).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "home-no-name");
  await page.getByRole("link", { name: "Додати ім’я" }).click();
  await expect(heading(page, "Профіль")).toBeVisible();
});
