import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register } from "./account.js";
import {
  addWish,
  befriend,
  expectNoViolations,
  expectTold,
  newList,
  picture,
  revoking,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const dialog = (page: Page) => page.getByRole("dialog");

async function signUp(page: Page, name: string) {
  const email = newEmail();
  await register(page, email, "a-password-123", name);
  await confirm(page, await emailCode(email));
  // signed in once the code step is gone
  await expect(page.getByLabel("Код", { exact: true })).toHaveCount(0);
}

/** A second person in their own browser profile. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

async function createGroup(page: Page, name: string) {
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill(name);
  await page.getByRole("radio", { name: "Дім" }).check();
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await expectTold(page, "Створено");
  await expect(heading(page, `🏡 ${name}`)).toBeVisible();
}

async function inviteLink(page: Page) {
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const link = await page.getByLabel("Посилання", { exact: true }).inputValue();
  expect(link).toMatch(/\/invite#[\w-]{43}$/);
  await button(page, "Закрити").click();
  await expect(dialog(page)).toHaveCount(0);
  return link;
}

test("a group is created, joined by link, seen by both and left", async ({ page, browser }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/people");
  await expect(page.getByRole("heading", { level: 2, name: "Ще немає груп" })).toBeVisible();
  await expect(button(page, "Створити групу")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "people-empty");
  await createGroup(page, "Сім’я");
  const link = await inviteLink(page);
  const group = page.url();

  const friend = await visitor(browser);
  await friend.goto(link);
  await expect(friend.getByText("Тебе запрошують у групу «Сім’я».")).toBeVisible();
  await button(friend, "Увійти або зареєструватися").click();
  await signUp(friend, "Андрій");
  // back at the invitation, and the token never left the fragment
  await expect(friend).toHaveURL(link);
  await button(friend, "Приєднатися").click();
  await expect(heading(friend, "🏡 Сім’я")).toBeVisible();
  await expect(friend.getByRole("listitem").filter({ hasText: "Оля" })).toContainText("Власник");
  await expect(friend.getByText("2 людини, ти учасник")).toBeVisible();
  // what the owner made is not shown to a member (#22)
  await expect(friend.getByText(/запрошення$/)).toHaveCount(0);
  await expectNoViolations(friend);

  await button(friend, "Запросити").click();
  await friend.getByRole("switch", { name: "Тільки для однієї людини" }).check();
  await button(friend, "Створити посилання").click();
  const once = await friend.getByLabel("Посилання", { exact: true }).inputValue();
  await expectNoViolations(friend);
  await picture(friend, "group-invite");
  await button(friend, "Закрити").click();
  await expect(friend.getByRole("heading", { name: "Твої запрошення" })).toBeVisible();
  await expect(friend.getByText("Тільки для однієї людини")).toBeVisible();
  await expect(revoking(friend)).toHaveCount(1);
  const third = await visitor(browser);
  await third.goto(once);
  await button(third, "Продовжити як гість").click();
  await third.getByLabel("Ім’я").fill("Дід Василь");
  await button(third, "Приєднатися").click();
  await expect(heading(third, "🏡 Сім’я")).toBeVisible();
  const late = await visitor(browser);
  await late.goto(once);
  await expect(late.getByText("Запрошення не діє")).toBeVisible();

  await friend.goto("/people");
  await expect(friend.getByRole("listitem").filter({ hasText: "Оля" })).toContainText("Сім’я");
  await expectNoViolations(friend);

  await friend.goto(group);
  await button(friend, "Налаштування групи").click();
  await expect(button(friend, "Назва й значок")).toHaveCount(0);
  await button(friend, "Вийти з групи").click();
  await friend.getByRole("alertdialog").getByRole("button", { name: "Вийти з групи" }).click();
  await expectTold(friend, "Готово, тебе там більше немає");
  await expect(heading(friend, "Люди")).toBeVisible();
  await expect(friend.getByRole("link", { name: /Сім’я/ })).toHaveCount(0);
});

test("the owner changes a role and removes a member, with a question first", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await createGroup(page, "Друзі");
  const link = await inviteLink(page);
  const friend = await visitor(browser);
  await friend.goto("/");
  await signUp(friend, "Андрій");
  await friend.goto(link);
  await button(friend, "Приєднатися").click();
  await expect(heading(friend, "🏡 Друзі")).toBeVisible();

  await page.reload();
  const row = page.getByRole("listitem").filter({ hasText: "Андрій" });
  await button(page, "Дії: Андрій").click();
  const change = page.getByRole("button", { name: /^Змінити роль/ });
  await expect(change).toContainText("Зараз: учасник");
  await change.click();
  await expect(page.getByRole("dialog", { name: "Роль: Андрій" })).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "group-role");
  await page.getByRole("radio", { name: /^Адмін/ }).check();
  await button(page, "Зберегти").click();
  await expectTold(page, "Збережено");
  await expect(row).toContainText("Адмін");

  await button(page, "Дії: Андрій").click();
  await button(page, "Прибрати з групи").click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText("Прибрати з групи: Андрій?");
  await question.getByRole("button", { name: "Скасувати" }).click();
  // the actions stay open once the question is answered
  await button(page, "Прибрати з групи").click();
  await question.getByRole("button", { name: "Прибрати з групи" }).click();
  await expectTold(page, "Прибрано");
  await expect(row).toHaveCount(0);

  await friend.reload();
  await expect(heading(friend, "Тут нічого немає")).toBeVisible();
});

test("a dead invitation says so", async ({ page }) => {
  await page.goto("/invite#no-such-token");

  await expect(page.getByText("Запрошення не діє")).toBeVisible();
});

test("a link that cannot be copied is selected, and a revoked one is not offered any more", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  await page.goto("/");
  await signUp(page, "Оля");
  await createGroup(page, "Сім’я");
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const field = page.getByLabel("Посилання", { exact: true });
  await button(page, "Скопіювати посилання").click();
  await expect(dialog(page).getByText(/Посилання виділено/)).toBeVisible();
  const selected = await field.evaluate((input: HTMLInputElement) =>
    input.value.slice(input.selectionStart ?? 0, input.selectionEnd ?? 0),
  );
  expect(selected).toBe(await field.inputValue());
  await expectNoViolations(page);
  await page.screenshot({ path: "e2e/test-results/screens/invite-copy-by-hand.png" });

  await button(page, "Закрити").click();
  await expect(page.getByText("Посилання від тебе")).toBeVisible();
  await expect(page.getByText(/^Діє ще 7 днів$/)).toBeVisible();
  await picture(page, "group-invites");
  await revoking(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Відкликати" }).click();
  await expectTold(page, "Прибрано");
  await expect(page.getByText("Активні запрошення")).toHaveCount(0);
  await button(page, "Запросити").click();
  await expect(button(page, "Створити посилання")).toBeVisible();
});

test("a group shows what its people wish for, leads to their lists and is passed on (#22)", async ({
  page,
  browser,
}) => {
  const photo = "https://photo.example.test/cup.png";
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await friend
    .context()
    .route(photo, (route) => route.fulfill({ path: "apps/web/public/icons/icon-512.png" }));
  await befriend(page, friend, "Андрій");
  await newList(page, "Мої бажання");
  await addWish(page, "Чашка", (form) => form.getByLabel("Посилання на фото").fill(photo));

  await friend.goto("/people");
  const card = friend.getByRole("link", { name: /^Сім’я 2 людини, ти учасник/ });
  await expect(card.locator("img")).toHaveAttribute("src", photo);
  await expectNoViolations(friend);
  await picture(friend, "people");
  await card.click();
  await expect(heading(friend, "🏡 Сім’я")).toBeVisible();
  await expect(friend.getByRole("listitem").filter({ hasText: "Андрій (ти)" })).toBeVisible();
  // the whole row is the link, not the name alone
  const olya = friend.getByRole("listitem").filter({ hasText: "Власник" });
  await olya.click({ position: { x: 20, y: 20 } });
  await expect(heading(friend, "Список: Оля")).toBeVisible();
  // one's own wishes are not among the photos
  await page.goto("/people");
  const own = page.getByRole("link", { name: /^Сім’я 2 людини, ти власник/ });
  await expect(own).toBeVisible();
  await expect(own.locator("img")).toHaveCount(0);

  await own.click();
  await button(page, "Налаштування групи").click();
  await picture(page, "group-menu");
  await button(page, "Передати власність").click();
  await expect(page.getByText("Ти станеш адміном. Гостям передати не можна.")).toBeVisible();
  const pass = button(page, "Передати");
  await expect(pass).toBeDisabled();
  await page.getByRole("radio", { name: /^Андрій/ }).check();
  await expectNoViolations(page);
  await picture(page, "group-transfer");
  await pass.click();
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText("Новий власник: Андрій. Ти станеш адміном.");
  await question.getByRole("button", { name: "Передати" }).click();
  await expectTold(page, "Збережено");
  await expect(page.getByText("2 людини, ти адмін")).toBeVisible();
  await button(page, "Налаштування групи").click();
  await expect(button(page, "Передати власність")).toHaveCount(0);
  await expect(button(page, "Вийти з групи")).toBeVisible();
});
