import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { english, keepAccountLanguage } from "./account.js";
import { homeTitle } from "./home-title.js";
import {
  button,
  closeSheet,
  dialog,
  expectNoSidewaysScroll,
  expectNoViolations,
  expectTold,
  picture,
} from "./people.js";

const tabs = [
  { link: "Головна", path: "/" },
  { link: "Списки", path: "/lists" },
  { link: "Дарую", path: "/gifting" },
  { link: "Люди", path: "/people" },
];

const nav = (page: Page) => page.getByRole("navigation");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });

async function controlledByServiceWorker(page: Page) {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test.describe("shell in Ukrainian", () => {
  test.use({ locale: "uk-UA" });

  test("every tab opens its screen and is marked current", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "uk");

    for (const tab of tabs) {
      await nav(page).getByRole("link", { name: tab.link }).click();
      await expect(page).toHaveURL(tab.path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(nav(page).getByRole("link", { name: tab.link })).toHaveAttribute(
        "aria-current",
        "page",
      );
    }
  });

  test("a page names its tab, and its heading gets the keyboard after a navigation", async ({
    page,
  }) => {
    const title = page.getByRole("heading", { level: 1 });
    await page.goto("/lists");
    await expect(page).toHaveTitle("Мої списки · present");
    // whoever has just opened the app starts at the top of the page
    await expect(title).not.toBeFocused();

    for (const [link, name] of [
      ["Дарую", "Я дарую"],
      ["Люди", "Люди"],
    ] as const) {
      await nav(page).getByRole("link", { name: link }).click();
      await expect(page).toHaveTitle(`${name} · present`);
      await expect(heading(page, name)).toBeFocused();
    }

    const trigger = page.getByRole("button", { name: "Нова група" });
    await trigger.click();
    await expect(title).not.toBeFocused();
    await page.getByRole("button", { name: "Закрити" }).click();
    await expect(trigger).toBeFocused();
  });

  test("the tab says that the connection is lost, and then the page again", async ({
    page,
    context,
  }) => {
    await page.goto("/people");
    await expect(page).toHaveTitle("Люди · present");
    await context.setOffline(true);
    await expect(page).toHaveTitle("Немає зв’язку · present");
    await context.setOffline(false);
    await expect(page).toHaveTitle("Люди · present");
  });

  test("an unknown address says so and leads home", async ({ page }) => {
    await page.goto("/nothing-here");
    await expect(heading(page, "Тут нічого немає")).toBeVisible();
    await page.getByRole("link", { name: "На головну" }).click();
    await expect(heading(page, homeTitle.uk)).toBeVisible();
  });

  test("tab targets are at least 44px", async ({ page }) => {
    await page.goto("/");
    const links = await nav(page).getByRole("link").all();
    for (const target of [...links, button(page, "Створити")]) {
      const box = await target.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test("the middle button makes things over the screen, which stays as it was (#16)", async ({
    page,
  }) => {
    await page.goto("/gifting?tab=past");
    const chosen = page.getByRole("button", { name: "Минулі" });
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
    const create = button(page, "Створити");
    await create.click();
    await expect(dialog(page).getByRole("button")).toHaveText([
      "",
      /^Бажання/,
      /^Список/,
      /^Подію/,
      /^Групу/,
    ]);
    await expectNoViolations(page);
    await picture(page, "create");
    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(create).toBeFocused();
    await expect(chosen).toHaveAttribute("aria-pressed", "true");

    await create.click();
    await button(page, /^Список/).click();
    await expect(page.getByLabel("Назва")).toBeVisible();
    await closeSheet(page);
    await create.click();
    await button(page, /^Подію/).click();
    await expect(page).toHaveURL("/events/new");
    await expect(dialog(page)).toHaveCount(0);
    await expect(heading(page, "Нова подія")).toBeFocused();
    await page.goBack();
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
  });

  test("nothing can be made while there is no connection (#16)", async ({ page, context }) => {
    await page.goto("/lists");
    await button(page, "Створити").click();
    await button(page, /^Бажання/).click();
    await page.getByLabel("Посилання з магазину").fill("shop.example.test/cup");
    await button(page, "Додати вручну").click();
    await page.getByLabel("Назва").fill("Синя чашка");
    await context.setOffline(true);
    await expect(heading(page, "Немає зв’язку")).toBeVisible();
    await expect(page.getByLabel("Назва")).toBeHidden();
    await expect(page.locator("nav button:visible")).toBeDisabled();
    await context.setOffline(false);
    await expect(page.getByLabel("Назва")).toHaveValue("Синя чашка");
    await expect(page.getByLabel("Посилання на товар")).toHaveValue("shop.example.test/cup");
  });

  test("on a narrow phone nothing scrolls sideways or ends under the bar (#16)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    for (const path of ["/", "/lists", "/new", "/gifting", "/events", "/people", "/profile"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expectNoSidewaysScroll(page);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const end = await page.evaluate(() => {
        const main = document.querySelector("main");
        return main
          ? main.getBoundingClientRect().bottom - parseFloat(getComputedStyle(main).paddingBottom)
          : Infinity;
      });
      const top = (await nav(page).boundingBox())?.y ?? 0;
      expect(end, path).toBeLessThanOrEqual(top);
    }
  });

  test("the bar is at the bottom on a phone and on the left on a desktop", async ({ page }) => {
    await page.goto("/");
    const phone = await nav(page).boundingBox();
    expect(phone && phone.y + phone.height).toBe(844);

    await page.setViewportSize({ width: 1280, height: 800 });
    const desktop = await nav(page).boundingBox();
    expect(desktop).toMatchObject({ x: 0, y: 0, width: 232, height: 800 });
  });

  test("language and theme are chosen in the profile and survive a reload", async ({ page }) => {
    await keepAccountLanguage(page);
    await page.goto("/");
    await page.getByRole("link", { name: "Профіль" }).click();
    await page.getByRole("radio", { name: "Темна" }).check();
    await page.getByRole("radio", { name: "English" }).check();

    await page.reload();

    await expect(heading(page, "Profile")).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 14, 16)");
  });
});

test.describe("shell defaults", () => {
  test.use({ locale: "en-US", storageState: english.state, colorScheme: "dark" });

  test("follows the browser language and the system theme", async ({ page }) => {
    await page.goto("/");
    await expect(heading(page, homeTitle.en)).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 14, 16)");
  });
});

test.describe("installable and offline", () => {
  test.use({ locale: "uk-UA" });

  test("has a manifest with icons that load", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = await (await request.get(href ?? "")).json();

    expect(manifest).toMatchObject({ name: "present", display: "standalone", start_url: "/" });
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512"]),
    );
    for (const icon of manifest.icons) {
      expect((await request.get(`/${icon.src}`)).headers()["content-type"]).toBe("image/png");
    }
  });

  test("loads offline and shows the offline state", async ({ page, context }) => {
    await controlledByServiceWorker(page);
    await context.setOffline(true);
    await page.goto("/lists");

    await expect(heading(page, "Немає зв’язку")).toBeVisible();

    await context.setOffline(false);
    await expect(heading(page, "Мої списки")).toBeVisible();
  });

  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } });

    test("the screens open to everyone show the offline state too (#35)", async ({
      page,
      context,
    }) => {
      await controlledByServiceWorker(page);
      await context.setOffline(true);
      for (const path of ["/shared#x", "/welcome", "/invite#x"]) {
        await page.goto(path);
        await expect(heading(page, "Немає зв’язку")).toBeVisible();
        await expect(page.getByText("Завантажуємо")).toHaveCount(0);
      }
      await picture(page, "invite-offline");
      await context.setOffline(false);
      await expect(page.getByText("Запрошення не діє")).toBeVisible();
    });

    test("what was typed to sign in waits for the connection (#35)", async ({ page, context }) => {
      await page.goto("/welcome");
      await page.getByRole("button", { name: "Увійти з поштою" }).click();
      await page.getByLabel("Пошта").fill("alice@example.test");
      await context.setOffline(true);
      await expect(heading(page, "Немає зв’язку")).toBeVisible();
      await context.setOffline(false);
      await expect(page.getByLabel("Пошта")).toHaveValue("alice@example.test");
    });
  });

  test("never caches an API response", async ({ page }) => {
    await controlledByServiceWorker(page);
    const cached = await page.evaluate(async () => {
      await fetch("/api/health").catch(() => undefined);
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        urls.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
      }
      return urls;
    });

    expect(cached).toContain("/index.html");
    expect(cached.filter((path) => path.startsWith("/api"))).toEqual([]);
  });
});

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`accessibility, ${colorScheme}`, () => {
    test.use({ locale: "uk-UA", colorScheme });

    test("shell screens pass axe", async ({ page }) => {
      for (const path of ["/", "/lists", "/profile", "/nothing-here"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const { violations } = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect(violations).toEqual([]);
      }
    });
  });
}

test.describe("review follow-ups", () => {
  test.use({ locale: "uk-UA", colorScheme: "light" });
  const themeColor = (page: Page) => page.locator('meta[name="theme-color"]');

  test("the browser bar follows the system theme while 'system' is chosen", async ({ page }) => {
    await page.goto("/");
    await expect(themeColor(page)).toHaveAttribute("content", "#ffffff");

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(themeColor(page)).toHaveAttribute("content", "#0e0e10");

    await page.goto("/profile");
    await page.getByRole("radio", { name: "Світла" }).check();
    await page.emulateMedia({ colorScheme: "light" });
    await page.emulateMedia({ colorScheme: "dark" });
    await expect(themeColor(page)).toHaveAttribute("content", "#ffffff");
  });

  test("an app that was just installed says so", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expectTold(page, "present на головному екрані");
  });

  test("an iPad that presents itself as a Mac gets the install hint", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Macintosh)" });
      Object.defineProperty(navigator, "maxTouchPoints", { get: () => 5 });
    });
    await page.goto("/profile");
    await expect(page.getByText("На початковий екран", { exact: false })).toBeVisible();
  });
});
