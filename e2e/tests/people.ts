import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register } from "./account.js";

// What several journeys do on the way to their own subject.

export const heading = (page: Page, name: string, level = 1) =>
  page.getByRole("heading", { level, name, exact: true });
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
export const dialog = (page: Page) => page.getByRole("dialog");

export async function signUp(page: Page, name: string) {
  const email = newEmail();
  await register(page, email, "a-password-123", name);
  await confirm(page, await emailCode(email));
  await expect(page.getByLabel("Код", { exact: true })).toHaveCount(0);
}

/** Another person in their own browser profile. */
export async function visitor(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

export async function newList(page: Page, title: string, audience?: string) {
  await page.goto("/lists");
  await button(page, "Новий список").click();
  await page.getByLabel("Назва").fill(title);
  await button(page, "Далі: хто бачить").click();
  if (audience) await dialog(page).getByRole("radio", { name: audience }).check();
  await button(page, "Створити список").click();
  await expect(heading(page, title)).toBeVisible();
}

export async function addWish(page: Page, title: string, fill?: (form: Page) => Promise<void>) {
  await button(page, "Додати бажання").click();
  await page.getByLabel("Назва").fill(title);
  await fill?.(page);
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
}

/** A group with a second person in it, who is then connected to the first. */
export async function befriend(page: Page, friend: Page, name: string) {
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill("Сім’я");
  await page.getByLabel("Значок").fill("🏠");
  await button(page, "Створити групу").click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  await friend.goto(await page.getByLabel("Посилання").inputValue());
  await button(friend, "Увійти або зареєструватися").click();
  await signUp(friend, name);
  await button(friend, "Приєднатися").click();
  await expect(heading(friend, "🏠 Сім’я")).toBeVisible();
}

/** A picture of a screen; CI keeps them with the run. */
export const picture = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/test-results/screens/${name}.png`, animations: "disabled" });

export const expectNoViolations = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
