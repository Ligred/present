import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  button,
  closeSheet,
  dialog,
  editProfile,
  expectNoSidewaysScroll,
  expectNoViolations,
  heading,
  openSetting,
  picture,
  signUp,
  visitor,
} from "./people.js";

// #25: the profile is a few rows with their values, and a guest has a menu of their own.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

const nav = (page: Page) => page.getByRole("navigation");
const question = (page: Page) => page.getByRole("alertdialog");

/** A guest in a group of Оля, on its screen. */
async function guestOf(owner: Page, browser: Browser) {
  await owner.goto("/");
  await signUp(owner, "Оля");
  await owner.goto("/people");
  await button(owner, "Нова група").click();
  await owner.getByLabel("Назва").fill("Сім’я");
  await owner.getByRole("radio", { name: "Дім" }).check();
  await dialog(owner).getByRole("button", { name: "Створити групу" }).click();
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  const guest = await visitor(browser);
  await guest.goto(await owner.getByLabel("Посилання", { exact: true }).inputValue());
  await button(guest, "Продовжити як гість").click();
  await guest.getByLabel("Ім’я").fill("Дід Василь");
  await button(guest, "Приєднатися").click();
  await expect(heading(guest, "🏡 Сім’я")).toBeVisible();
  return guest;
}

test("the profile and its sheets fit every width, in both themes", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("/");
  await signUp(page, "Оля");
  const sheets = { edit: "Ім’я та фото", theme: "Тема", language: "Мова" };
  for (const width of [360, 834, 1280, 1600]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/profile");
    await expect(button(page, /^Тема/)).toContainText("Як у системі");
    await expect(button(page, /^Мова/)).toContainText("Українська");
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expectNoSidewaysScroll(page);
      await picture(page, `profile-${width}-${colorScheme}`);
      // the other two are laid out like these
      if (width !== 360 && width !== 1280) continue;
      await expectNoViolations(page);
      for (const [name, row] of Object.entries(sheets)) {
        await openSetting(page, row);
        await expectNoViolations(page);
        await picture(page, `profile-${name}-${width}-${colorScheme}`);
        await closeSheet(page);
      }
    }
  }
});

test("a theme and a language apply at once, and their sheets stay open", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/profile");
  await openSetting(page, "Тема");
  for (const [name, theme] of [
    ["Темна", "dark"],
    ["Світла", "light"],
  ] as const) {
    await dialog(page).getByRole("radio", { name }).check();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expectNoViolations(page);
  }
  await closeSheet(page);

  await openSetting(page, "Мова");
  await dialog(page).getByRole("radio", { name: "English" }).check();
  await expect(dialog(page).getByRole("heading")).toHaveText("Language");
  await expectNoViolations(page);
  await closeSheet(page, "Close");
  await expect(heading(page, "Profile")).toBeVisible();
  await expect(button(page, /^Theme/)).toContainText("Light");
  await expect(page).toHaveURL("/profile");
});

test("what was written about oneself is not lost by a tap beside it", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await editProfile(page);
  const name = page.getByLabel("Ім’я", { exact: true });
  await name.fill("Ольга");
  await page.keyboard.press("Escape");
  await expect(question(page)).toContainText("Відкинути написане?");
  await button(page, "Залишити").click();
  await expect(name).toHaveValue("Ольга");
});

test("nobody leaves with one tap, and a guest is told that it is for good", async ({
  page,
  browser,
}) => {
  const guest = await guestOf(page, browser);
  for (const [who, title, body] of [
    [page, "Вийти?", "Щоб повернутись, увійди ще раз."],
    [guest, "Вийти з гостьового доступу?", "Гостьовий доступ пропаде назавжди."],
  ] as const) {
    await who.goto("/profile");
    await button(who, "Вийти").click();
    await expect(question(who).getByRole("heading")).toHaveText(title);
    await expect(question(who)).toContainText(body);
    await expectNoViolations(who);
    await picture(who, who === guest ? "sign-out-guest" : "sign-out");
    await button(who, "Скасувати").click();
    await expect(question(who)).toHaveCount(0);
    await expect(heading(who, "Профіль")).toBeVisible();

    await button(who, "Вийти").click();
    await question(who).getByRole("button", { name: "Вийти" }).click();
    await expect(who).toHaveURL(/\/welcome/);
  }
});

test("a guest has three tabs, and everything else is reached from them", async ({
  page,
  browser,
}) => {
  const guest = await guestOf(page, browser);
  const refused: string[] = [];
  guest.on("response", (answer) => {
    if (answer.status() === 403) refused.push(answer.url());
  });
  const tabs = ["Головна", "Я дарую", "Мої списки"];
  await expect(nav(guest).getByRole("link")).toHaveText(tabs);
  await expect(nav(guest).getByRole("button")).toHaveCount(0);
  for (const [tab, title] of [
    ["Я дарую", "Я дарую"],
    ["Мої списки", "Мої списки"],
    ["Головна", "Привіт, Дід Василь"],
  ] as const) {
    await nav(guest).getByRole("link", { name: tab }).click();
    await expect(heading(guest, title)).toBeVisible();
    await expect(nav(guest).getByRole("link", { name: tab })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
  for (const [link, title] of [
    ["Усі групи", "Люди"],
    ["Усі події", "Події"],
  ] as const) {
    await nav(guest).getByRole("link", { name: "Головна" }).click();
    await guest.locator("main").getByRole("link", { name: link }).click();
    await expect(heading(guest, title)).toBeVisible();
  }
  await guest.goto("/lists");
  await expect(button(guest, "Новий список")).toBeVisible();

  await guest.goto("/profile");
  await expect(guest.getByText("Гість", { exact: true })).toBeVisible();
  await expect(guest.getByText("Створи акаунт, щоб нічого не загубити.")).toBeVisible();
  for (const width of [360, 834, 1280]) {
    await guest.setViewportSize({ width, height: 800 });
    await expect(nav(guest).getByRole("link")).toHaveCount(3);
    await expect(nav(guest).getByRole("button")).toHaveCount(0);
    await expectNoSidewaysScroll(guest);
    await expectNoViolations(guest);
    await picture(guest, `guest-profile-${width}`);
  }
  expect(refused).toEqual([]);
});

test.describe("installing", () => {
  test("where the browser can do it, one sheet asks and the browser does the rest", async ({
    page,
  }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await page.goto("/profile");
    await expect(button(page, /^Тема/)).toBeVisible();
    await page.evaluate(() => {
      const event = new Event("beforeinstallprompt");
      const prompt = () => {
        document.documentElement.dataset.asked = "yes";
        return Promise.resolve();
      };
      window.dispatchEvent(Object.assign(event, { prompt }));
    });
    await openSetting(page, "Встановити застосунок");
    await expect(dialog(page).getByRole("heading")).toHaveText("Встановити present");
    await expectNoViolations(page);
    await picture(page, "install");
    await button(page, "Встановити").click();
    await expect(page.locator("html")).toHaveAttribute("data-asked", "yes");
    await expect(dialog(page)).toHaveCount(0);
  });

  const webKit = "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5";
  for (const [device, system, place] of [
    ["iphone", "iPhone; CPU iPhone OS 18_5 like Mac OS X", "Внизу Safari"],
    // an iPad calls itself a Mac
    ["ipad", "Macintosh; Intel Mac OS X 10_15_7", "Вгорі Safari"],
  ] as const) {
    test.describe(device, () => {
      test.use({ userAgent: `Mozilla/5.0 (${system}) ${webKit} Safari/605.1.15` });

      test("Safari gets three steps, and not in the installed app", async ({ page }) => {
        await page.addInitScript(() => {
          Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
        });
        await page.goto("/");
        await signUp(page, "Оля");
        await page.goto("/profile");
        await openSetting(page, "Встановити застосунок");
        await expect(dialog(page).getByRole("listitem")).toHaveText([
          new RegExp(`^1\\..*${place}$`),
          /^2\. «На початковий екран»/,
          /^3\. Натисни «Додати»$/,
        ]);
        await expectNoViolations(page);
        await picture(page, `install-${device}`);
        await button(page, "Зрозуміло").click();
        await expect(dialog(page)).toHaveCount(0);

        await page.addInitScript(() => {
          const real = window.matchMedia.bind(window);
          window.matchMedia = (query) =>
            real(query === "(display-mode: standalone)" ? "all" : query);
        });
        await page.reload();
        await expect(button(page, /^Тема/)).toBeVisible();
        await expect(button(page, /^Встановити застосунок/)).toHaveCount(0);
      });
    });
  }
});
