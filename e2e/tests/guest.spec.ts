import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { codeField, confirm, emailCode, newEmail, register, signIn } from "./account.js";
import { dialog, expectNoViolations, expectTold, openSetting, picture } from "./people.js";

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
  await button(page, "Зайти як гість").click();
  await page.getByLabel("Ім’я").fill("Гість Петро");
  await button(page, "Приєднатися").click();
  await expect(heading(page, "🏡 Сім’я")).toBeVisible();
}

/** From the banner of the profile to the letter with a code, or to the account that is there. */
async function saveAccess(page: Page, email: string) {
  await page.goto("/profile");
  await button(page, "Створити").click();
  await expect(page.getByText("Усе твоє лишиться: групи, списки, подарунки.")).toBeVisible();
  await button(page, "Додати пошту й пароль").click();
  await page.getByLabel("Пошта").fill(email);
  await page.getByLabel("Новий пароль").fill(password);
  await button(page, "Надіслати код").click();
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
  // the sheet is open there at once
  await guest.getByRole("link", { name: "Створити акаунт" }).click();
  await expect(guest).toHaveURL("/profile");
  await expect(dialog(guest).getByRole("heading", { name: "Зберегти доступ" })).toBeVisible();
  await expect(guest.getByText(/Google/)).toHaveCount(0);
  await expectNoViolations(guest);
  await picture(guest, "guest-upgrade");
  await button(guest, "Додати пошту й пароль").click();
  const email = newEmail();
  await guest.getByLabel("Пошта").fill(email);
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await codeField(guest).fill(await emailCode(email));
  await button(guest, "Підтвердити").click();

  await expectTold(guest, "Акаунт створено. Усе на місці");
  await expect(button(guest, "Створити").and(guest.locator("main button"))).toHaveCount(0);
  await expect(guest.getByText(email)).toBeVisible();
  await expect(guest.getByRole("navigation").getByRole("link")).toHaveText([
    "Головна",
    "Списки",
    "Дарую",
    "Люди",
  ]);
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
  await saveAccess(guest, newEmail());
  await expect(codeField(guest)).toBeVisible();
  await button(guest, "Інша пошта").click();
  // the local auth server waits a second between two letters
  await guest.waitForTimeout(1500);

  // the step before the letter outlives a reload too, all but the password
  const email = newEmail();
  await guest.getByLabel("Пошта").fill(email);
  await guest.getByLabel("Новий пароль").fill(password);
  await guest.reload();
  await expect(guest.getByLabel("Пошта")).toHaveValue(email);
  await expect(guest.getByLabel("Новий пароль")).toHaveValue("");
  const kept = await guest.evaluate(() => JSON.stringify([sessionStorage, localStorage]));
  expect(kept).toContain(email);
  expect(kept).not.toContain(password);
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Надіслати код").click();
  await expect(guest.getByText(`Надіслали 6 цифр на ${email}.`)).toBeVisible();
  await emailCode(email);
  await guest.reload();
  await expect(guest.getByText(`Надіслали 6 цифр на ${email}.`)).toBeVisible();
  await expectNoViolations(guest);
  await picture(guest, "guest-upgrade-code");
  // nothing is lost by closing it
  await button(guest, "Закрити").click();
  await expect(dialog(guest)).toHaveCount(0);
  // and it does not come back by itself
  await guest.reload();
  await expect(button(guest, "Створити")).toBeVisible();
  await expect(dialog(guest)).toHaveCount(0);
  await button(guest, "Створити").click();

  await guest.waitForTimeout(1500);
  const asked = Date.now();
  await button(guest, "Надіслати новий код").click();
  await expect(dialog(guest).getByRole("status")).toHaveText("Новий код надіслано");
  await codeField(guest).fill(await emailCode(email, asked));
  // it was never stored, so it is asked for again
  await guest.getByLabel("Новий пароль").fill(password);
  await button(guest, "Підтвердити").click();
  await expectTold(guest, "Акаунт створено. Усе на місці");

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

  await saveAccess(guest, email);
  await expect(guest.getByText("Такий акаунт уже є.")).toBeVisible();
  await guest.getByLabel("Пароль", { exact: true }).fill("not-the-password");
  await button(guest, "Увійти й перенести").click();
  await expect(guest.getByRole("alert")).toBeVisible();
  await guest.goto(group);
  await expect(mine(guest)).toContainText("гість");

  // left in the middle of it, the sheet is open at the same step
  await guest.goto("/profile");
  await expect(guest.getByText("Такий акаунт уже є.")).toBeVisible();
  await guest.getByLabel("Пароль", { exact: true }).fill(password);
  await button(guest, "Увійти й перенести").click();
  await expectTold(guest, "Перенесено у твій акаунт");
  await expect(guest.getByText("Андрій", { exact: true })).toBeVisible();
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
  await saveAccess(guest, email);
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
  await tab("Мої списки").click();
  await expect(heading(guest, "Мої списки")).toBeVisible();

  await owner.reload();
  await button(owner, "Дії: Гість Петро").click();
  await button(owner, "Прибрати з групи").click();
  await owner.getByRole("alertdialog").getByRole("button", { name: "Прибрати з групи" }).click();
  await expect(mine(owner)).toHaveCount(0);

  // in the app that is open, and on each address opened anew
  await tab("Я дарую").click();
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
  await button(guest, "Закрити").click();
  await expect(dialog(guest)).toHaveCount(0);
  await expect(button(guest, "Видалити акаунт")).toBeVisible();
  // nothing that the server would refuse (FR-013)
  await expect(guest.getByRole("button", { name: /^Ім’я та фото/ })).toHaveCount(0);
  const refused: string[] = [];
  guest.on("response", (answer) => {
    if (answer.status() === 403) refused.push(answer.url());
  });
  await openSetting(guest, "Мова");
  await guest.getByRole("radio", { name: "English" }).check();
  await guest.getByRole("radio", { name: "Українська" }).check();
  await guest.keyboard.press("Escape");
  await expect(dialog(guest)).toHaveCount(0);
  expect(refused).toEqual([]);

  // a new invite opens the group at once
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  await guest.goto(await owner.getByLabel("Посилання", { exact: true }).inputValue());
  await button(guest, "Приєднатися").click();
  await expect(heading(guest, "🏡 Сім’я")).toBeVisible();
});
