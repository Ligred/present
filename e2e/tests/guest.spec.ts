import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register } from "./account.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const password = "a-password-123";
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const codeField = (page: Page) => page.getByLabel("Код", { exact: true });

async function fresh(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

async function signUp(page: Page, name: string) {
  const email = newEmail();
  await register(page, email, password, name);
  await confirm(page, await emailCode(email));
  await expect(codeField(page)).toHaveCount(0);
  return email;
}

/** An owner in their own browser, with a group and an invite link to it. */
async function invitation(browser: Browser) {
  const owner = await fresh(browser);
  await owner.goto("/");
  const email = await signUp(owner, "Оля");
  await owner.goto("/people");
  await button(owner, "Нова група").click();
  await owner.getByLabel("Назва").fill("Сім’я");
  await owner.getByLabel("Значок").fill("🏠");
  await button(owner, "Створити групу").click();
  await expect(heading(owner, "🏠 Сім’я")).toBeVisible();
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  const link = await owner.getByLabel("Посилання").inputValue();
  return { owner, email, link, group: owner.url() };
}

async function joinAsGuest(page: Page, link: string) {
  await page.goto(link);
  await button(page, "Продовжити як гість").click();
  await page.getByLabel("Ім’я").fill("Гість Петро");
  await button(page, "Приєднатися").click();
  await expect(heading(page, "🏠 Сім’я")).toBeVisible();
}

const mine = (page: Page) => page.getByRole("listitem").filter({ hasText: "Гість Петро" });

test("a guest joins by link, adds an email and keeps the membership", async ({ browser }) => {
  const { owner, link, group } = await invitation(browser);
  const guest = await fresh(browser);
  await joinAsGuest(guest, link);
  await expect(mine(guest)).toContainText("гість");
  await expect(button(guest, "Запросити")).toHaveCount(0);
  await expect(button(guest, "Вийти з групи")).toHaveCount(0);

  await guest.goto("/");
  await expect(guest.getByText("Доступ є лише в цьому браузері.")).toBeVisible();
  await guest.getByRole("link", { name: "Створити акаунт" }).click();
  const email = newEmail();
  await guest.getByLabel("Пошта").fill(email);
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await codeField(guest).fill(await emailCode(email));
  await button(guest, "Підтвердити").click();

  await expect(guest.getByRole("heading", { name: "Зберегти доступ" })).toHaveCount(0);
  await guest.goto(group);
  await expect(mine(guest)).not.toContainText("гість");
  await expect(button(guest, "Запросити")).toBeVisible();
  await owner.reload();
  await expect(mine(owner)).not.toContainText("гість");
});

test("a guest merges into an existing account, and a wrong password changes nothing", async ({
  browser,
}) => {
  const { owner, link, group } = await invitation(browser);
  const other = await fresh(browser);
  await other.goto("/");
  const email = await signUp(other, "Андрій");
  const guest = await fresh(browser);
  await joinAsGuest(guest, link);

  await guest.goto("/profile");
  await guest.getByLabel("Пошта").fill(email);
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await expect(guest.getByText("Такий акаунт уже є.")).toBeVisible();
  await guest.getByLabel("Пароль", { exact: true }).fill("not-the-password");
  await button(guest, "Увійти й перенести").click();
  await expect(guest.getByRole("alert")).toBeVisible();
  await guest.goto(group);
  await expect(mine(guest)).toContainText("гість");

  await guest.goto("/profile");
  await guest.getByLabel("Пошта").fill(email);
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await guest.getByLabel("Пароль", { exact: true }).fill(password);
  await button(guest, "Увійти й перенести").click();
  await expect(guest.getByLabel("Ім’я")).toHaveValue("Андрій");
  await expect(button(guest, "Увійти й перенести")).toHaveCount(0);

  await expect(async () => {
    await owner.reload();
    await expect(owner.getByRole("listitem").filter({ hasText: "Андрій" })).toBeVisible();
    await expect(mine(owner)).toHaveCount(0);
  }).toPass();
});

test("a guest deletes the account and is gone from the group", async ({ browser }) => {
  const { owner, link } = await invitation(browser);
  const guest = await fresh(browser);
  await joinAsGuest(guest, link);

  await guest.goto("/profile");
  expect((await new AxeBuilder({ page: guest }).analyze()).violations).toEqual([]);
  await button(guest, "Видалити акаунт").click();
  const final = button(guest, "Видалити назавжди");
  await expect(final).toBeDisabled();
  await guest.getByLabel("Напиши «видалити», щоб підтвердити").fill("видалити");
  await final.click();

  await expect(button(guest, "Увійти поштою")).toBeVisible();
  await owner.reload();
  await expect(heading(owner, "🏠 Сім’я")).toBeVisible();
  await expect(mine(owner)).toHaveCount(0);
});
