import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { codeField, confirm, emailCode, newEmail, register, signIn } from "./account.js";
import { expectTold, picture } from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const password = "a-password-123";
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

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
  await owner.getByRole("radio", { name: "Дім" }).check();
  await owner.getByRole("dialog").getByRole("button", { name: "Створити групу" }).click();
  await expect(heading(owner, "🏡 Сім’я")).toBeVisible();
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  const link = await owner.getByLabel("Посилання", { exact: true }).inputValue();
  return { owner, email, link, group: owner.url() };
}

async function joinAsGuest(page: Page, link: string) {
  await page.goto(link);
  await button(page, "Продовжити як гість").click();
  await page.getByLabel("Ім’я").fill("Гість Петро");
  await button(page, "Приєднатися").click();
  await expect(heading(page, "🏡 Сім’я")).toBeVisible();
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

  await expectTold(guest, "Акаунт створено. Усе на місці");
  await expect(guest.getByRole("heading", { name: "Зберегти доступ" })).toHaveCount(0);
  await guest.goto(group);
  await expect(mine(guest)).not.toContainText("гість");
  await expect(button(guest, "Запросити")).toBeVisible();
  await owner.reload();
  await expect(mine(owner)).not.toContainText("гість");
});

test("a guest who waits for the code can go on after a reload, a new code or a typo", async ({
  browser,
}) => {
  const { link } = await invitation(browser);
  const guest = await fresh(browser);
  await joinAsGuest(guest, link);
  await guest.goto("/profile");
  await guest.getByLabel("Пошта").fill(newEmail());
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await expect(codeField(guest)).toBeVisible();
  await button(guest, "Інша пошта").click();
  // the local auth server waits a second between two letters
  await guest.waitForTimeout(1500);

  const email = newEmail();
  await guest.getByLabel("Пошта").fill(email);
  await button(guest, "Надіслати код").click();
  await expect(guest.getByText(`Надіслали 6 цифр на ${email}.`)).toBeVisible();
  await emailCode(email);
  await guest.reload();
  await expect(guest.getByText(`Надіслали 6 цифр на ${email}.`)).toBeVisible();
  expect((await new AxeBuilder({ page: guest }).analyze()).violations).toEqual([]);

  await guest.waitForTimeout(1500);
  const asked = Date.now();
  await button(guest, "Надіслати новий код").click();
  await expectTold(guest, "Новий код надіслано");
  await codeField(guest).fill(await emailCode(email, asked));
  // it was never stored, so it is asked for again
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Підтвердити").click();
  await expect(guest.getByRole("heading", { name: "Зберегти доступ" })).toHaveCount(0);

  const later = await fresh(browser);
  await later.goto("/");
  await signIn(later, email, password);
  await expect(later.getByRole("navigation")).toBeVisible();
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
  await expectTold(guest, "Перенесено у твій акаунт");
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

  await expect(button(guest, "Увійти з поштою")).toBeVisible();
  await owner.reload();
  await expect(heading(owner, "🏡 Сім’я")).toBeVisible();
  await expect(mine(owner)).toHaveCount(0);
});

test("a guest who does not fit into the account waits, and moves later (#31)", async ({
  browser,
}) => {
  const { link } = await invitation(browser);
  const other = await fresh(browser);
  await other.goto("/");
  const email = await signUp(other, "Андрій");
  const guest = await fresh(browser);
  await joinAsGuest(guest, link);

  const moving = "**/api/me/merge-guest";
  await guest.route(moving, (route) =>
    route.fulfill({ status: 409, json: { code: "LIST_LIMIT", message: "Too many lists" } }),
  );
  await guest.goto("/profile");
  await guest.getByLabel("Пошта").fill(email);
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await guest.getByLabel("Пароль", { exact: true }).fill(password);
  await button(guest, "Увійти й перенести").click();
  await expect(guest.getByText("ще не перейшли сюди", { exact: false })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("alert")).toContainText("Можна мати 50 списків.");
  await picture(guest, "guest-not-moved");

  await guest.unroute(moving);
  const moved = guest.waitForResponse(moving);
  await button(guest, "Спробувати ще раз").click();
  expect((await moved).status()).toBe(204);
  await expect(guest.getByRole("alert")).toHaveCount(0);
  await guest.goto("/people");
  await expect(guest.getByRole("link", { name: /Сім’я \d+ люд/ })).toBeVisible();
});

test("a guest whose group is gone is told so on every tab (#39)", async ({ browser }) => {
  const { owner, link } = await invitation(browser);
  const guest = await fresh(browser);
  await joinAsGuest(guest, link);
  const noGroup = guest.getByRole("heading", { name: "Ти зараз не в групі" });
  const tab = (name: string) => guest.getByRole("navigation").getByRole("link", { name });
  await tab("Списки").click();
  await expect(heading(guest, "Мої списки")).toBeVisible();

  await owner.reload();
  await button(owner, "Дії: Гість Петро").click();
  await button(owner, "Прибрати з групи").click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Прибрати з групи" }).click();
  await expect(mine(owner)).toHaveCount(0);

  // in the app that is open, and on each address opened anew
  await tab("Дарую").click();
  await expect(noGroup).toBeVisible();
  for (const path of ["/", "/lists", "/new", "/gifting", "/people", "/events"]) {
    await guest.goto(path);
    await expect(noGroup, path).toBeVisible();
    await expect(guest.getByRole("alert"), path).toHaveCount(0);
  }
  expect((await new AxeBuilder({ page: guest }).analyze()).violations).toEqual([]);
  await picture(guest, "guest-no-group");

  await guest.getByRole("link", { name: "Створити акаунт" }).click();
  await expect(heading(guest, "Профіль")).toBeVisible();
  await expect(button(guest, "Зберегти")).toHaveCount(0);
  await expect(button(guest, "Видалити акаунт")).toBeVisible();

  // a new invite opens the group at once
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  await guest.goto(await owner.getByLabel("Посилання", { exact: true }).inputValue());
  await button(guest, "Приєднатися").click();
  await expect(heading(guest, "🏡 Сім’я")).toBeVisible();
});
