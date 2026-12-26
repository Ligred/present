import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register } from "./account.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const heading = (page: Page, name: string, level = 1) =>
  page.getByRole("heading", { level, name, exact: true });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const dialog = (page: Page) => page.getByRole("dialog");

async function signUp(page: Page, name: string) {
  const email = newEmail();
  await register(page, email, "a-password-123", name);
  await confirm(page, await emailCode(email));
  await expect(page.getByLabel("Код", { exact: true })).toHaveCount(0);
}

/** Another person in their own browser profile. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

async function newList(page: Page, title: string, audience?: string) {
  await page.goto("/lists");
  await button(page, "Новий список").click();
  await page.getByLabel("Назва").fill(title);
  await button(page, "Далі: хто бачить").click();
  if (audience) await dialog(page).getByRole("radio", { name: audience }).check();
  await button(page, "Створити список").click();
  await expect(heading(page, title)).toBeVisible();
}

async function addWish(page: Page, title: string, fill?: (form: Page) => Promise<void>) {
  await button(page, "Додати бажання").click();
  await page.getByLabel("Назва").fill(title);
  await fill?.(page);
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
}

/** A group with a second person in it, who is then connected to the first. */
async function befriend(page: Page, friend: Page, name: string) {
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
const picture = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/test-results/screens/${name}.png`, animations: "disabled" });

const expectNoViolations = async (page: Page) =>
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("the first wish makes the first list", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/lists");
  await expect(heading(page, "Ще немає списків", 2)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "lists-empty");

  await page.goto("/new");
  await button(page, /^Бажання/).click();
  await expect(dialog(page)).toContainText("Його бачитимуть твої групи, коли вони з’являться.");
  await page.getByLabel("Назва").fill("Навушники");
  await page.getByLabel("Ціна").fill("12,999");
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toContainText("Напиши ціну числом");
  await page.getByLabel("Ціна").fill("12 999");
  await expectNoViolations(page);
  await picture(page, "new-wish");
  await button(page, "Додати в список").click();

  await expect(heading(page, "Мої бажання")).toBeVisible();
  await expect(button(page, /Навушники.*12\s999\s₴/)).toBeVisible();
  // there is no group yet, so nobody else sees it
  await expect(button(page, "Зараз не бачить ніхто інший")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "own-list");
  await page.goto("/lists");
  await expect(page.getByRole("link", { name: /Мої бажання/ })).toBeVisible();
  await picture(page, "lists");
});

test("a list is filled, changed and deleted", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Для дому", "Тільки я");
  await addWish(page, "Плед");
  await addWish(page, "Чашка", async (form) => {
    await form.getByLabel("Посилання на товар").fill("shop.example.test/cup");
    await form.getByLabel("Примітка").fill("синя");
    await form.getByRole("radio", { name: "Дуже" }).check();
  });

  await button(page, /Чашка/).click();
  await expect(dialog(page)).toContainText("синя");
  await expect(
    page.getByRole("link", { name: "Відкрити в магазині: shop.example.test" }),
  ).toHaveAttribute("href", "https://shop.example.test/cup");
  await expectNoViolations(page);
  await picture(page, "own-wish");
  await button(page, "Перенести вгору").click();
  await expect(page.getByRole("listitem").filter({ hasText: /Плед|Чашка/ })).toContainText([
    "Чашка",
    "Плед",
  ]);

  await button(page, /Чашка/).click();
  await button(page, "Редагувати").click();
  await expect(page.getByLabel("Примітка")).toHaveValue("синя");
  await page.getByLabel("Назва").fill("Велика чашка");
  await button(page, "Зберегти").click();
  await button(page, /Велика чашка/).click();
  await button(page, "Видалити").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
  await expect(button(page, /Велика чашка/)).toHaveCount(0);

  await button(page, "Дії зі списком").click();
  await button(page, "Видалити список").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити список" }).click();
  await expect(heading(page, "Ще немає списків", 2)).toBeVisible();
});

test("a wish moves to another list, and its form says who sees it there", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Для дому", "Тільки я");
  await newList(page, "За посиланням", "Усі, хто має посилання");
  await addWish(page, "Плед");

  await button(page, /Плед/).click();
  await button(page, "Редагувати").click();
  await expect(dialog(page)).toContainText("Бачить кожен, хто має посилання");
  await dialog(page).getByRole("combobox", { name: "Список" }).selectOption("Для дому");
  await expect(dialog(page)).toContainText("Бачу тільки я");
  await button(page, "Зберегти").click();
  await expect(heading(page, "Для дому")).toBeVisible();
  await expect(button(page, /Плед/)).toBeVisible();

  await page.goto("/lists");
  await page.getByRole("link", { name: /За посиланням/ }).click();
  await button(page, "Бачить кожен, хто має посилання").click();
  await dialog(page).getByRole("radio", { name: "Тільки я" }).check();
  await expect(dialog(page)).toContainText("Посилання перестане працювати.");
});

test("a friend sees a list until the owner narrows it", async ({ page, browser }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");
  await newList(page, "Мої бажання");
  await addWish(page, "Плед");
  await newList(page, "Секретне", "Тільки я");

  await friend.goto("/people");
  await friend.getByRole("link", { name: /Оля/ }).click();
  await expect(heading(friend, "Список: Оля")).toBeVisible();
  await expect(heading(friend, "Мої бажання", 2)).toBeVisible();
  await expect(friend.getByText("Секретне")).toHaveCount(0);
  await picture(friend, "friend-list");
  await button(friend, /Плед/).click();
  await picture(friend, "friend-wish");
  await expect(button(friend, "Редагувати")).toHaveCount(0);
  await expectNoViolations(friend);

  await page.goto("/lists");
  await page.getByRole("link", { name: /Мої бажання/ }).click();
  await button(page, "Бачать усі мої групи").click();
  await page.getByRole("radio", { name: /Вибрані люди й групи/ }).check();
  await expect(button(page, "Зберегти")).toBeDisabled();
  await page.getByRole("checkbox", { name: "Андрій" }).check();
  await expectNoViolations(page);
  await picture(page, "audience");
  await button(page, "Зберегти").click();
  await expect(button(page, "Бачать: Андрій")).toBeVisible();
  await friend.reload();
  await expect(heading(friend, "Мої бажання", 2)).toBeVisible();

  await button(page, "Бачать: Андрій").click();
  await page.getByRole("radio", { name: "Тільки я" }).check();
  await button(page, "Зберегти").click();
  await expect(button(page, "Бачу тільки я")).toBeVisible();
  await friend.reload();
  await expect(friend.getByText(/Можливо, список закрили/)).toBeVisible();
  await friend.goto("/people");
  await friend.getByRole("link", { name: /Оля/ }).click();
  await expect(heading(friend, "Відкритих списків немає", 2)).toBeVisible();
});

test("a share link is read signed out, survives sign-in and dies on reset", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await addWish(page, "Плед");
  await button(page, "Поділитися").click();
  await expect(dialog(page)).toContainText("навіть без входу");
  await button(page, "Зробити доступним").click();
  const link = await page.getByLabel("Посилання", { exact: true }).inputValue();
  expect(link).toMatch(/\/shared#[\w-]{43}$/);
  await expectNoViolations(page);
  await picture(page, "share-link");

  const reader = await visitor(browser);
  await reader.goto(link);
  await expect(heading(reader, "Список: Оля")).toBeVisible();
  await expect(button(reader, /Плед/)).toBeVisible();
  await expectNoViolations(reader);
  await picture(reader, "shared-signed-out");
  await button(reader, "Увійти").click();
  await button(reader, "Назад").click();
  await expect(heading(reader, "Список: Оля")).toBeVisible();
  await button(reader, "Увійти").click();
  await signUp(reader, "Перехожий");
  await expect(reader.getByText("Ти тут за посиланням.")).toBeVisible();
  await expect(button(reader, /Плед/)).toBeVisible();

  await button(page, "Скинути посилання").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Скинути посилання" }).click();
  await expect(page.getByLabel("Посилання", { exact: true })).not.toHaveValue(link);
  await reader.reload();
  await expect(heading(reader, "Нічого немає")).toBeVisible();
  await reader.goto(link);
  await reader.reload();
  await expect(reader.getByText("Посилання не діє")).toBeVisible();
});
