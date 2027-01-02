import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register } from "./account.js";
import { closeSheet, revoking } from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dead = (page: Page) => page.getByText("Запрошення не діє");

async function fresh(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

test("an invite link without a working token offers no way in", async ({ page }) => {
  for (const address of ["/invite", "/invite#", "/invite#made-up-token"]) {
    await page.goto(address);
    await expect(dead(page), address).toBeVisible();
    await expect(button(page, "Продовжити як гість")).toHaveCount(0);
    await expect(button(page, "Увійти або зареєструватися")).toHaveCount(0);
  }
});

test("an invite revoked after the page opened lets no guest in", async ({ browser }) => {
  const owner = await fresh(browser);
  await owner.goto("/");
  const email = newEmail();
  await register(owner, email, "a-password-123", "Оля");
  await confirm(owner, await emailCode(email));
  await expect(owner.getByLabel("Код", { exact: true })).toHaveCount(0);
  await owner.goto("/people");
  await button(owner, "Нова група").click();
  await owner.getByLabel("Назва").fill("Сім’я");
  await owner.getByRole("radio", { name: "Дім" }).check();
  await owner.getByRole("dialog").getByRole("button", { name: "Створити групу" }).click();
  await expect(owner.getByRole("heading", { level: 1, name: "🏡 Сім’я" })).toBeVisible();
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  const link = await owner.getByLabel("Посилання", { exact: true }).inputValue();

  const guest = await fresh(browser);
  await guest.goto(link);
  await expect(guest.getByText("Тебе запрошують у групу «Сім’я».")).toBeVisible();
  await closeSheet(owner);
  await revoking(owner).click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Відкликати" }).click();
  await expect(revoking(owner)).toHaveCount(0);

  await button(guest, "Продовжити як гість").click();
  await guest.getByLabel("Ім’я").fill("Гість Петро");
  await button(guest, "Приєднатися").click();

  await expect(guest.getByRole("alert").filter({ hasText: "Запрошення не діє" })).toBeVisible();
  await expect(guest.getByRole("heading", { level: 1, name: "🏡 Сім’я" })).toHaveCount(0);
  expect(new URL(guest.url()).pathname).toBe("/invite");
  await guest.reload();
  await expect(dead(guest)).toBeVisible();
  await expect(button(guest, "Продовжити як гість")).toHaveCount(0);
});
