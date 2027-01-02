import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register, signIn } from "./account.js";
import { revoking } from "./people.js";

// T013 acceptance: US2 scenarios 1 to 4 on the Group and People screens, the join flow for an
// existing account, a revoked invitation, and a member who opens the invitation again.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const password = "a-password-123";
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const row = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

async function fresh(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

async function signUp(page: Page, name: string) {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, password, name);
  await confirm(page, await emailCode(email));
  await expect(page.getByLabel("Код", { exact: true })).toHaveCount(0);
  return email;
}

async function createGroup(page: Page, name: string) {
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill(name);
  await page.getByRole("radio", { name: "Дім" }).check();
  await page.getByRole("dialog").getByRole("button", { name: "Створити групу" }).click();
  await expect(heading(page, `🏡 ${name}`)).toBeVisible();
}

async function inviteLink(page: Page) {
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const link = await page.getByLabel("Посилання", { exact: true }).inputValue();
  await button(page, "Закрити").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  return link;
}

async function joinBy(page: Page, link: string, group: string) {
  await page.goto(link);
  await button(page, "Приєднатися").click();
  await expect(heading(page, `🏡 ${group}`)).toBeVisible();
}

test("an existing account signs in from the invitation and joins; a member reopens it", async ({
  page,
  browser,
}) => {
  await signUp(page, "Оля");
  await createGroup(page, "Сім’я");
  await expect(row(page, "Оля")).toContainText("Власник");
  const link = await inviteLink(page);
  const elsewhere = await fresh(browser);
  const email = await signUp(elsewhere, "Андрій");
  await elsewhere.context().close();

  const friend = await fresh(browser);
  await friend.goto(link);
  await button(friend, "Увійти або зареєструватись").click();
  await signIn(friend, email, password);
  await expect(friend).toHaveURL(link);
  await button(friend, "Приєднатися").click();
  await expect(heading(friend, "🏡 Сім’я")).toBeVisible();
  await expect(row(friend, "Андрій")).toContainText("Учасник");

  // members who open the link again only open the group, and use no place
  for (const member of [friend, page]) {
    await member.goto(link);
    await expect(heading(member, "Ти вже в групі «Сім’я»")).toBeVisible();
    await expect(button(member, "Приєднатися")).toHaveCount(0);
    await member.getByRole("link", { name: "Відкрити групу" }).click();
    await expect(heading(member, "🏡 Сім’я")).toBeVisible();
  }
  await expect(row(page, "Андрій")).toContainText("Учасник");
  await expect(page.getByText(/^Діє ще 7 днів, 1 вхід$/)).toBeVisible();
});

test("a revoked invitation lets nobody in", async ({ page, browser }) => {
  await signUp(page, "Оля");
  await createGroup(page, "Друзі");
  const link = await inviteLink(page);

  await revoking(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Відкликати" }).click();
  await expect(page.getByText("Активні запрошення")).toHaveCount(0);

  const visitor = await fresh(browser);
  await visitor.goto(link);
  await expect(visitor.getByText("Запрошення вже не діє")).toBeVisible();
  await expect(button(visitor, "Зайти як гість")).toHaveCount(0);
});

/** The role is chosen in a sheet of its own (#22). */
async function give(page: Page, role: string) {
  await button(page, "Дії: Андрій").click();
  await page.getByRole("button", { name: /^Змінити роль/ }).click();
  await page.getByRole("radio", { name: new RegExp(`^${role}`) }).check();
  await button(page, "Зберегти").click();
}

test("a new role reaches the member on their next request", async ({ page, browser }) => {
  await signUp(page, "Оля");
  await createGroup(page, "Друзі");
  const link = await inviteLink(page);
  const friend = await fresh(browser);
  await signUp(friend, "Андрій");
  await joinBy(friend, link, "Друзі");
  // a member has nothing to change there (#22)
  const look = button(friend, "Назва й значок");
  await button(friend, "Налаштування групи").click();
  await expect(button(friend, "Вийти з групи")).toBeVisible();
  await expect(look).toHaveCount(0);

  await page.reload();
  await give(page, "Адмін");
  await expect(row(page, "Андрій")).toContainText("Адмін");
  await friend.reload();
  await button(friend, "Налаштування групи").click();
  await look.click();
  await friend.getByLabel("Назва", { exact: true }).fill("Сусіди");
  await button(friend, "Зберегти").click();
  await expect(heading(friend, "🏡 Сусіди")).toBeVisible();
  await page.reload();
  await expect(heading(page, "🏡 Сусіди")).toBeVisible();

  await give(page, "Учасник");
  await expect(row(page, "Андрій")).toContainText("Учасник");
  await friend.reload();
  await expect(row(friend, "Андрій")).toContainText("Учасник");
  await button(friend, "Налаштування групи").click();
  await expect(button(friend, "Вийти з групи")).toBeVisible();
  await expect(look).toHaveCount(0);
});

test("someone in two groups shows once on People, with both groups", async ({ page, browser }) => {
  await signUp(page, "Оля");
  await createGroup(page, "Сім’я");
  const family = await inviteLink(page);
  await createGroup(page, "Друзі");
  const friends = await inviteLink(page);
  const friend = await fresh(browser);
  await signUp(friend, "Андрій");
  await joinBy(friend, family, "Сім’я");
  await joinBy(friend, friends, "Друзі");

  await friend.goto("/people");
  // a person is a link to their lists since phase 3, and names the shared groups too
  await expect(friend.getByRole("link", { name: /^Сім’я/ })).toContainText("2 людини");
  await expect(friend.getByRole("link", { name: /^Друзі/ })).toContainText("2 людини");
  await expect(row(friend, "Оля")).toHaveCount(1);
  await expect(row(friend, "Оля")).toContainText("Сім’я, Друзі");
  await page.goto("/people");
  await expect(row(page, "Андрій")).toHaveCount(1);
  await expect(row(page, "Андрій")).toContainText("Сім’я, Друзі");
});
