import { expect, test, type Page } from "@playwright/test";
import {
  addWish,
  button,
  dialog,
  editProfile,
  expectNoViolations,
  heading,
  newList,
  party,
  picture,
  signUp,
} from "./people.js";

// T065: nothing typed is lost, and there is always a way on and a way back.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

const back = (page: Page) => page.getByRole("link", { name: "Назад" });

test("what was being typed is still there when the connection is back (FR-042)", async ({
  page,
  context,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await button(page, "Додати бажання").click();
  await page.getByLabel("Назва").fill("Синя чашка");

  await context.setOffline(true);
  await expect(heading(page, "Немає зв’язку")).toBeVisible();
  await expect(page.getByText("Нічого не загубилось", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Назва")).toBeHidden();
  // the form is behind this, and nothing done here closes it
  await page.mouse.click(20, 20);
  await page.keyboard.press("Escape");
  const again = button(page, "Спробувати ще");
  await again.click();
  await expect(page.getByText("Зв’язку все ще немає.", { exact: false })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel("Назва")).toHaveValue("Синя чашка");

  // a browser that is wrong about the connection: the server is asked, and nothing loads anew
  await page.evaluate(() => {
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });
    window.dispatchEvent(new Event("offline"));
  });
  await expect(heading(page, "Немає зв’язку")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "offline");
  await again.click();
  await expect(heading(page, "Немає зв’язку")).toHaveCount(0);
  await expect(page.getByLabel("Назва")).toHaveValue("Синя чашка");
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, /^Синя чашка/)).toBeVisible();

  await editProfile(page);
  await page.getByLabel("Ім’я", { exact: true }).fill("Оля Коваль");
  await context.setOffline(true);
  await expect(heading(page, "Немає зв’язку")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByLabel("Ім’я", { exact: true })).toHaveValue("Оля Коваль");
});

test("back leads to where the person came from, or up when they came from nowhere", async ({
  page: owner,
  browser,
}) => {
  const { first } = await party(owner, browser);
  await addWish(owner, "Чашка");

  await first.goto("/");
  await first.getByRole("region", { name: "Близькі" }).getByRole("link", { name: /Оля/ }).click();
  await expect(heading(first, "Список: Оля")).toBeVisible();
  await back(first).click();
  await expect(first).toHaveURL("/");

  await first.getByRole("region", { name: "Групи" }).getByRole("link", { name: /Сім’я/ }).click();
  await expect(heading(first, "🏡 Сім’я")).toBeVisible();
  await back(first).click();
  await expect(first).toHaveURL("/");
  await first.getByRole("link", { name: "Профіль" }).click();
  await expect(heading(first, "Профіль")).toBeVisible();
  await back(first).click();
  await expect(first).toHaveURL("/");

  // an address from a chat, in a tab of its own
  await first.getByRole("region", { name: "Групи" }).getByRole("link", { name: /Сім’я/ }).click();
  await expect(heading(first, "🏡 Сім’я")).toBeVisible();
  const other = await first.context().newPage();
  await other.goto(first.url());
  await expect(heading(other, "🏡 Сім’я")).toBeVisible();
  await back(other).click();
  await expect(other).toHaveURL("/people");
  await expectNoViolations(other);
  await picture(other, "people-faces");

  // two screens up from an address, and not to and fro between them
  await other.goto("/events/new");
  await expect(heading(other, "Нова подія")).toBeVisible();
  await back(other).click();
  await expect(other).toHaveURL("/events");
  await back(other).click();
  await expect(other).toHaveURL("/");
});

test("a group that cannot be read says so and can be tried again", async ({ page }) => {
  await page.goto("/people");
  await signUp(page, "Оля");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill("Друзі");
  await page.getByRole("radio", { name: "Спорт" }).check();
  await expectNoViolations(page);
  await picture(page, "group-new");
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await expect(heading(page, "⚽ Друзі")).toBeVisible();

  const broken = "**/api/groups/*";
  await page.route(broken, (route) => route.fulfill({ status: 500, json: {} }));
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText("Щось пішло не так. Спробуй ще раз.");
  await expect(heading(page, "Тут нічого немає")).toHaveCount(0);
  await page.unroute(broken);
  await button(page, "Спробувати ще раз").click();
  await expect(heading(page, "⚽ Друзі")).toBeVisible();
  await page.goto("/groups/00000000-0000-4000-8000-000000000000");
  await expect(heading(page, "Тут нічого немає")).toBeVisible();
});
