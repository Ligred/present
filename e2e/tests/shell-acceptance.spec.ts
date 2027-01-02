import { expect, test, type Page, type Response } from "@playwright/test";
import { english, keepAccountLanguage } from "./account.js";
import { homeTitle } from "./home-title.js";

const screens = [
  { path: "/", uk: homeTitle.uk, en: homeTitle.en, tab: "Home" },
  { path: "/lists", uk: "Мої списки", en: "My lists", tab: "Lists" },
  { path: "/gifting", uk: "Я дарую", en: "I am giving", tab: "Giving" },
  { path: "/people", uk: "Люди", en: "People", tab: "People" },
];

type Manifest = {
  short_name: string;
  lang: string;
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

const nav = (page: Page) => page.getByRole("navigation");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const html = (page: Page) => page.locator("html");
const themeColor = (page: Page) => page.locator('meta[name="theme-color"]');

async function controlledByServiceWorker(page: Page) {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

async function openProfile(page: Page) {
  await page.goto("/profile");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

test.describe("installable", () => {
  test.use({ locale: "uk-UA" });

  test("a service worker controls the whole app from the root", async ({ page }) => {
    await controlledByServiceWorker(page);
    const registration = () =>
      page.evaluate(async () => {
        const found = await navigator.serviceWorker.getRegistration();
        return {
          scope: found ? new URL(found.scope).pathname : null,
          state: found?.active?.state ?? null,
        };
      });

    await expect.poll(registration).toEqual({ scope: "/", state: "activated" });
  });

  test("the manifest names the app and its icons are real images of the stated size", async ({
    page,
    request,
  }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = (await (await request.get(href ?? "")).json()) as Manifest;

    expect(manifest).toMatchObject({
      short_name: "present",
      lang: "uk",
      background_color: "#ffffff",
      theme_color: "#ffffff",
    });
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);

    for (const icon of manifest.icons) {
      const size = await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return `${image.naturalWidth}x${image.naturalHeight}`;
      }, `/${icon.src}`);
      expect(size).toBe(icon.sizes);
    }
  });

  test("the home screen icon for iOS loads", async ({ page, request }) => {
    await page.goto("/");
    const href = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
    const icon = await request.get(href ?? "");

    expect(icon.ok()).toBe(true);
    expect(icon.headers()["content-type"]).toBe("image/png");
  });
});

test.describe("offline", () => {
  test.use({ locale: "uk-UA" });

  test("every address opens offline and shows the offline state with the tab bar", async ({
    page,
    context,
  }) => {
    await controlledByServiceWorker(page);
    await context.setOffline(true);

    const tabs = screens.map((screen) => screen.path);
    for (const path of [...tabs, "/new", "/profile", "/nothing-here"]) {
      await page.goto(path);
      await expect(heading(page, "Немає зв’язку")).toBeVisible();
      await expect(nav(page)).toBeVisible();
    }
  });

  test("losing and regaining the connection swaps the screen in place", async ({
    page,
    context,
  }) => {
    await page.goto("/people");
    await expect(heading(page, "Люди")).toBeVisible();

    await context.setOffline(true);
    await expect(heading(page, "Немає зв’язку")).toBeVisible();

    await context.setOffline(false);
    await expect(heading(page, "Люди")).toBeVisible();
  });
});

test.describe("offline in English", () => {
  test.use({ locale: "en-US", storageState: english.state });

  test("the offline state is translated", async ({ page, context }) => {
    await controlledByServiceWorker(page);
    await context.setOffline(true);
    await page.goto("/lists");

    await expect(heading(page, "No connection")).toBeVisible();
  });
});

test.describe("API responses and the service worker", () => {
  test.use({ locale: "uk-UA" });

  test("an API request is never answered by the service worker or its cache", async ({
    page,
    context,
  }) => {
    await controlledByServiceWorker(page);
    const apiResponses: Response[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.startsWith("/api")) apiResponses.push(response);
    });

    // online first, so a caching worker would have had its chance to store the answer
    await page.evaluate(async () => {
      await fetch("/api/health").catch(() => undefined);
    });
    await context.setOffline(true);
    const offline = await page.evaluate(() =>
      fetch("/api/health").then(
        () => "answered",
        () => "failed",
      ),
    );

    expect(offline).toBe("failed");
    expect(apiResponses.length).toBeGreaterThan(0);
    expect(apiResponses.filter((response) => response.fromServiceWorker())).toEqual([]);
  });

  test("opening an API address does not get the app shell from the service worker", async ({
    page,
    context,
  }) => {
    await controlledByServiceWorker(page);

    const online = await page.goto("/api/health");
    expect(online?.fromServiceWorker()).toBe(false);

    await page.goto("/");
    await context.setOffline(true);
    await expect(page.goto("/api/health")).rejects.toThrow();

    await context.setOffline(false);
    await page.goto("/");
    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        urls.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
      }
      return urls;
    });
    expect(cached.filter((path) => path.startsWith("/api"))).toEqual([]);
  });
});

test.describe("themes", () => {
  test.use({ locale: "uk-UA", colorScheme: "dark" });

  test("light chosen on a dark system wins and survives a reload", async ({ page }) => {
    await openProfile(page);
    await page.getByRole("radio", { name: "Світла" }).check();
    await expect(html(page)).toHaveAttribute("data-theme", "light");

    await page.reload();

    await expect(html(page)).toHaveAttribute("data-theme", "light");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
    await expect(page.getByRole("radio", { name: "Світла" })).toBeChecked();
    await expect(themeColor(page)).toHaveAttribute("content", "#ffffff");
  });

  test("dark colors the browser bar too", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await openProfile(page);
    await page.getByRole("radio", { name: "Темна" }).check();
    await expect(themeColor(page)).toHaveAttribute("content", "#0e0e10");

    await page.reload();

    await expect(themeColor(page)).toHaveAttribute("content", "#0e0e10");
    await expect(page.getByRole("radio", { name: "Темна" })).toBeChecked();
  });

  test("system follows the device after a reload and when the device changes", async ({ page }) => {
    await openProfile(page);
    await page.getByRole("radio", { name: "Світла" }).check();
    await page.getByRole("radio", { name: "Як у системі" }).check();

    await page.reload();

    await expect(html(page)).not.toHaveAttribute("data-theme");
    await expect(page.getByRole("radio", { name: "Як у системі" })).toBeChecked();
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 14, 16)");

    await page.emulateMedia({ colorScheme: "light" });
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  });
});

test.describe("languages", () => {
  test.use({ locale: "en-US", storageState: english.state });

  test.beforeEach(({ page }) => keepAccountLanguage(page));

  test("Ukrainian chosen in an English browser applies at once and survives a reload", async ({
    page,
  }) => {
    await openProfile(page);
    await expect(heading(page, "Profile")).toBeVisible();

    await page.getByRole("radio", { name: "Українська" }).check();

    await expect(heading(page, "Профіль")).toBeVisible();
    await expect(nav(page).getByRole("link", { name: "Списки" })).toBeVisible();
    await expect(html(page)).toHaveAttribute("lang", "uk");

    await page.reload();

    await expect(heading(page, "Профіль")).toBeVisible();
    await expect(page.getByRole("radio", { name: "Українська" })).toBeChecked();
    await expect(html(page)).toHaveAttribute("lang", "uk");
  });

  test("switching back to English works without a reload", async ({ page }) => {
    await openProfile(page);
    await page.getByRole("radio", { name: "Українська" }).check();
    await expect(heading(page, "Профіль")).toBeVisible();

    await page.getByRole("radio", { name: "English" }).check();

    await expect(heading(page, "Profile")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Main menu" })).toBeVisible();
    await expect(html(page)).toHaveAttribute("lang", "en");
  });
});

test.describe("navigation in English", () => {
  test.use({ locale: "en-US", storageState: english.state });

  test("every tab reaches its screen", async ({ page }) => {
    await page.goto("/");
    for (const screen of screens) {
      await nav(page).getByRole("link", { name: screen.tab }).click();
      await expect(page).toHaveURL(screen.path);
      await expect(heading(page, screen.en)).toBeVisible();
    }
  });

  test("an unknown nested address shows not found and leads home", async ({ page }) => {
    await page.goto("/lists/nothing/here");
    await expect(heading(page, "There is nothing here")).toBeVisible();

    await page.getByRole("link", { name: "Go home" }).click();
    await expect(page).toHaveURL("/");
    await expect(heading(page, homeTitle.en)).toBeVisible();
  });
});

test.describe("routes by address", () => {
  test.use({ locale: "uk-UA" });

  test("each screen opens directly and keeps the tab bar", async ({ page }) => {
    const others = [
      { path: "/new", uk: "Створити" },
      { path: "/profile", uk: "Профіль" },
    ];
    for (const screen of [...screens, ...others]) {
      await page.goto(screen.path);
      await expect(heading(page, screen.uk)).toBeVisible();
      await expect(nav(page)).toBeVisible();
    }
  });

  test("the profile button on Home opens the profile and back returns", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Профіль" }).click();
    await expect(page).toHaveURL("/profile");
    await expect(heading(page, "Профіль")).toBeVisible();

    await page.goBack();
    await expect(heading(page, homeTitle.uk)).toBeVisible();
  });
});
