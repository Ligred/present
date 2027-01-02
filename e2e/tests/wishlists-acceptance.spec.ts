import { expect, test, type Browser, type Page } from "@playwright/test";
import { confirm, emailCode, english, newEmail, register } from "./account.js";

// Everyone here but the guest and their host is the person signed in once for all tests.
// Their lists stay, so every list has a name of its own and is read by that name.

const heading = (page: Page, name: string, level = 1) =>
  page.getByRole("heading", { level, name, exact: true });
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
const dialog = (page: Page) => page.getByRole("dialog");
const unique = (name: string) => `${name} ${Date.now()}`;

const makeList = (page: Page) => button(page, /^(Новий|Створити) список$/).click();
const wishByHand = async (page: Page) => {
  await button(page, "Додати бажання").click();
  await button(page, "Додати вручну").click();
};

async function newList(page: Page, title: string) {
  await page.goto("/lists");
  await makeList(page);
  await page.getByLabel("Назва").fill(title);
  await button(page, "Далі: хто бачить").click();
  await dialog(page).getByRole("radio", { name: "Тільки я" }).check();
  await dialog(page).getByRole("button", { name: "Створити список" }).click();
  await expect(button(page, "Бачу тільки я")).toBeVisible();
}

async function addWish(page: Page, title: string) {
  await wishByHand(page);
  await page.getByLabel("Назва").fill(title);
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
}

/** Someone without a session, in their own browser profile. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  return context.newPage();
}

test.describe("in Ukrainian", () => {
  test.use({ locale: "uk-UA" });

  test("a guest is offered no link: not for a new list, not later (US8.4)", async ({ browser }) => {
    const host = await visitor(browser);
    await host.goto("/");
    const email = newEmail();
    await register(host, email, "a-password-123", "Оля");
    await confirm(host, await emailCode(email));
    await expect(host.getByLabel("Код", { exact: true })).toHaveCount(0);
    await host.goto("/people");
    await button(host, "Нова група").click();
    await host.getByLabel("Назва").fill("Сім’я");
    await host.getByRole("radio", { name: "Дім" }).check();
    await dialog(host).getByRole("button", { name: "Створити групу" }).click();
    await button(host, "Запросити").click();
    await button(host, "Створити посилання").click();
    const guest = await visitor(browser);
    await guest.goto(await host.getByLabel("Посилання", { exact: true }).inputValue());
    await button(guest, "Продовжити як гість").click();
    await guest.getByLabel("Ім’я").fill("Гість Петро");
    await button(guest, "Приєднатися").click();
    await expect(heading(guest, "🏡 Сім’я")).toBeVisible();

    const choices = dialog(guest).getByRole("radio");
    const link = dialog(guest).getByRole("radio", { name: "Усі, хто має посилання" });
    await guest.goto("/lists");
    await makeList(guest);
    await guest.getByLabel("Назва").fill("Гостьовий");
    await button(guest, "Далі: хто бачить").click();
    await expect(choices).toHaveCount(3);
    await expect(link).toHaveCount(0);
    await dialog(guest).getByRole("button", { name: "Створити список" }).click();

    await expect(heading(guest, "Гостьовий")).toBeVisible();
    await expect(button(guest, /Поділитися/)).toHaveCount(0);
    await button(guest, "Бачать усі мої групи").click();
    await expect(choices).toHaveCount(3);
    await expect(link).toHaveCount(0);
    await button(guest, "Закрити").click();
    await button(guest, "Дії зі списком").click();
    await expect(button(guest, "Хто бачить")).toBeVisible();
    await expect(button(guest, "Посилання на список")).toHaveCount(0);
  });

  test("the keyboard opens a wish, and Escape returns to its tile", async ({ page }) => {
    await newList(page, unique("Клавіатура"));
    await addWish(page, "Плед");
    await addWish(page, "Чашка");

    const tile = button(page, /Чашка/);
    await tile.focus();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toBeVisible();
    await expect(heading(page, "Чашка", 2)).toBeVisible();
    // focus is inside, so a screen reader and the next Tab start there
    await expect
      .poll(() => dialog(page).evaluate((box) => box.contains(document.activeElement)))
      .toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(tile).toBeFocused();

    // a sheet with steps closes from any step and starts from the first one again
    const menu = button(page, "Дії зі списком");
    await menu.focus();
    await page.keyboard.press("Enter");
    await button(page, "Назва й опис").press("Enter");
    await expect(page.getByLabel("Опис", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(menu).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(button(page, "Назва й опис")).toBeVisible();
  });

  test.describe("on a narrow phone", () => {
    test.use({ viewport: { width: 360, height: 740 } });

    test("long names never make a screen scroll sideways", async ({ page }) => {
      const fits = async (where: string) => {
        const wide = await page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll("dialog, [role$=dialog]")]
            .filter((box) => box.scrollWidth > box.clientWidth)
            .map((box) => `${box.tagName} ${box.scrollWidth} > ${box.clientWidth}`),
        );
        expect(wide, where).toEqual([]);
      };
      // the longest a name can be, with nowhere to break it
      const title = `${Date.now()}`.padEnd(120, "Щ");
      const wish = "Ж".repeat(120);
      await newList(page, title);
      await fits("an empty list");
      await addWish(page, wish);
      await expect(button(page, new RegExp(wish))).toBeVisible();
      await fits("a list");
      await button(page, new RegExp(wish)).click();
      await expect(heading(page, wish, 2)).toBeVisible();
      await fits("a wish");
      await button(page, "Видалити").click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await fits("a question about a wish");
      await page.getByRole("alertdialog").getByRole("button", { name: "Залишити" }).click();
      await page.goto("/lists");
      await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
      await fits("all lists");
    });
  });

  test.describe("when a request fails", () => {
    // so that the test, not the service worker, answers
    test.use({ serviceWorkers: "block" });

    test("a list says so, keeps what was typed and comes back", async ({ page, context }) => {
      const title = unique("Збій");
      await newList(page, title);
      const failure = page
        .getByRole("alert")
        .filter({ hasText: "Щось пішло не так. Спробуй ще раз." });
      const broken = /\/api\/wishlists\/[^/]+(?:\/items)?$/;
      await page.route(broken, (route) =>
        route.fulfill({ status: 500, json: { statusCode: 500, message: "Internal server error" } }),
      );

      await wishByHand(page);
      await page.getByLabel("Назва").fill("Плед");
      await button(page, "Додати в список").click();
      await expect(dialog(page).getByRole("alert")).toBeVisible();
      await expect(page.getByLabel("Назва")).toHaveValue("Плед");

      await page.reload();
      await expect(failure).toBeVisible();
      await expect(heading(page, title)).toHaveCount(0);
      await page.unroute(broken);
      await page.reload();
      await expect(heading(page, title)).toBeVisible();
      await expect(button(page, /Плед/)).toHaveCount(0);

      await context.setOffline(true);
      await expect(heading(page, "Немає зв’язку")).toBeVisible();
      await context.setOffline(false);
      await expect(heading(page, title)).toBeVisible();
    });
  });
});

test.describe("in English", () => {
  test.use({ locale: "en-US", storageState: english.state });

  test("a list, its audience and a wish have no Ukrainian left", async ({ page }) => {
    const title = unique("Home");
    const cyrillic = /[\u0400-\u04FF]/;
    await page.goto("/lists");
    await expect(heading(page, "My lists")).toBeVisible();
    await button(page, /^(New|Create) list$/).click();
    await page.getByLabel("Name").fill(title);
    await button(page, "Next: who sees it").click();
    await expect(dialog(page)).toContainText("Anyone can read it without signing in");
    await expect(dialog(page)).not.toContainText(cyrillic);
    await dialog(page).getByRole("radio", { name: "Only me" }).check();
    await dialog(page).getByRole("button", { name: "Create list" }).click();
    await expect(page.getByText("The list is ready.", { exact: false })).toBeVisible();
    await page.reload();
    await expect(heading(page, "Nothing here yet", 2)).toBeVisible();

    await button(page, "Add a wish").click();
    await expect(dialog(page)).not.toContainText(cyrillic);
    await button(page, "Add by hand").click();
    await expect(dialog(page)).not.toContainText(cyrillic);
    await page.getByLabel("Name").fill("Headphones");
    await page.getByLabel("Price").fill("1299.50");
    await page.getByRole("radio", { name: "A lot" }).check();
    await button(page, "Add to list").click();
    await expect(dialog(page)).toHaveCount(0);

    await expect(button(page, "Only I see it")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(cyrillic);
    const tile = button(page, /Headphones.*₴1,299\.50/);
    await tile.click();
    await expect(dialog(page)).toContainText("Wanted a lot");
    await expect(button(page, "Move to the top")).toHaveCount(0);
    await expect(dialog(page)).not.toContainText(cyrillic);
    await button(page, "Close").click();
    await expect(dialog(page)).toHaveCount(0);
    await button(page, "List actions").click();
    await expect(button(page, "Name and description")).toBeVisible();
    await expect(dialog(page)).not.toContainText(cyrillic);
  });
});
