import { expect, test, type Page } from "@playwright/test";
import { english, keepAccountLanguage, seeded } from "./account.js";
import { homeTitle } from "./home-title.js";

const tabs = [
  { link: "Головна", path: "/", title: homeTitle.uk },
  { link: "Списки", path: "/lists", title: "Мої списки" },
  { link: "Дарую", path: "/gifting", title: "Я дарую" },
  { link: "Люди", path: "/people", title: "Люди" },
];

const screens = ["/", "/lists", "/new", "/gifting", "/people", "/profile", "/nothing-here"];
const keyLike = /\b(?:nav|home|lists|add|gifting|people|profile|offline|notFound)\.[A-Za-z]+\b/;

const nav = (page: Page) => page.getByRole("navigation");
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const isApi = (url: URL) => url.pathname === "/api" || url.pathname.startsWith("/api/");

function storeBeforeLoad(page: Page, values: Record<string, string>) {
  return page.addInitScript((entries) => {
    for (const [key, value] of Object.entries(entries)) localStorage.setItem(key, value);
  }, values);
}

async function controlledByServiceWorker(page: Page) {
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/** Visible text and accessible names of the current screen. */
async function screenText(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  return page.evaluate(() =>
    [
      document.body.innerText,
      ...[...document.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label")),
    ].join("\n"),
  );
}

test.describe("corrupted stored theme, light system", () => {
  test.use({ locale: "uk-UA", colorScheme: "light" });

  for (const stored of ["neon", "", "DARK", " dark", '"dark"', "dark".repeat(2000)]) {
    test(`falls back to the system theme for ${JSON.stringify(stored.slice(0, 12))}`, async ({
      page,
    }) => {
      await storeBeforeLoad(page, { "present.theme": stored });
      await page.goto("/profile");

      await expect(heading(page, "Профіль")).toBeVisible();
      expect(await page.locator("html").getAttribute("data-theme")).toBeNull();
      await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
      await expect(page.getByRole("radio", { name: "Як у системі" })).toBeChecked();
    });
  }

  test("a new choice replaces the corrupted value", async ({ page }) => {
    await storeBeforeLoad(page, { "present.theme": "neon" });
    await page.goto("/profile");
    await page.getByRole("radio", { name: "Темна" }).check();

    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 14, 16)");
    expect(await page.evaluate(() => localStorage.getItem("present.theme"))).toBe("dark");
  });
});

test.describe("corrupted stored theme, dark system", () => {
  test.use({ locale: "uk-UA", colorScheme: "dark" });

  test("follows the dark system theme", async ({ page }) => {
    await storeBeforeLoad(page, { "present.theme": "midnight" });
    await page.goto("/");

    await expect(heading(page, homeTitle.uk)).toBeVisible();
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(14, 14, 16)");
  });
});

test.describe("corrupted stored language, English browser", () => {
  test.use({ locale: "en-US", storageState: english.state });

  for (const stored of ["EN", "en-US", "fr", "", "__proto__", "Українська"]) {
    test(`ignores ${JSON.stringify(stored)} and follows the browser`, async ({ page }) => {
      await storeBeforeLoad(page, { "present.lang": stored });
      await page.goto("/");

      await expect(heading(page, homeTitle.en)).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(nav(page)).toHaveAttribute("aria-label", "Main menu");
    });
  }
});

test.describe("corrupted stored language, Ukrainian browser", () => {
  test.use({ locale: "uk-UA" });

  for (const stored of ["en-GB", "English", "UK"]) {
    test(`ignores ${JSON.stringify(stored)} and follows the browser`, async ({ page }) => {
      await storeBeforeLoad(page, { "present.lang": stored });
      await page.goto("/");

      await expect(heading(page, homeTitle.uk)).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "uk");
    });
  }
});

for (const locale of ["pl-PL", "de-DE", "ru-RU"]) {
  test.describe(`unsupported browser language ${locale}`, () => {
    test.use({ locale });

    test("falls back to Ukrainian, also with a corrupted stored value", async ({ page }) => {
      await storeBeforeLoad(page, { "present.lang": "garbage" });
      await page.goto("/profile");

      await expect(heading(page, "Профіль")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "uk");
      await expect(page.getByRole("radio", { name: "Українська" })).toBeChecked();
    });
  });
}

test.describe("connection lost mid-session", () => {
  test.use({ locale: "uk-UA" });

  test("the offline state comes and goes without a reload", async ({ page, context }) => {
    await page.goto("/profile");
    await expect(heading(page, "Профіль")).toBeVisible();

    await context.setOffline(true);
    await expect(heading(page, "Немає зв’язку")).toBeVisible();

    await context.setOffline(false);
    await expect(heading(page, "Профіль")).toBeVisible();

    await context.setOffline(true);
    await nav(page).getByRole("link", { name: "Люди" }).click();
    await expect(page).toHaveURL("/people");
    await expect(heading(page, "Немає зв’язку")).toBeVisible();

    await context.setOffline(false);
    await expect(heading(page, "Люди")).toBeVisible();
  });

  test("quick flapping ends in the state of the last change", async ({ page, context }) => {
    await page.goto("/lists");
    for (const offline of [true, false, true, false, true]) await context.setOffline(offline);
    await expect(heading(page, "Немає зв’язку")).toBeVisible();

    await context.setOffline(false);
    await expect(heading(page, "Мої списки")).toBeVisible();
  });

  test("an unknown address that loses the connection shows the offline state", async ({
    page,
    context,
  }) => {
    await page.goto("/nothing-here");
    await expect(heading(page, "Тут нічого немає")).toBeVisible();

    await context.setOffline(true);
    await expect(heading(page, "Немає зв’язку")).toBeVisible();
    await context.setOffline(false);
    await expect(heading(page, "Тут нічого немає")).toBeVisible();
  });
});

test.describe("connection lost in English", () => {
  test.use({ locale: "en-US", storageState: english.state });

  test("the offline state is translated", async ({ page, context }) => {
    await page.goto("/");
    await context.setOffline(true);
    await expect(heading(page, "No connection")).toBeVisible();
    await context.setOffline(false);
    await expect(heading(page, homeTitle.en)).toBeVisible();
  });
});

test.describe("service worker and API", () => {
  test.use({ locale: "uk-UA" });

  test("an API answer that changes is fresh every time and never comes from a cache", async ({
    page,
    context,
  }) => {
    let served = 0;
    let answering = true;
    await context.route(
      (url) => url.pathname === "/api/adversarial-probe",
      (route) => {
        if (!answering) return route.abort();
        served += 1;
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: { "cache-control": "no-store" },
          body: JSON.stringify({ served }),
        });
      },
    );
    await controlledByServiceWorker(page);

    const read = () =>
      page.evaluate(async () => {
        try {
          const response = await fetch("/api/adversarial-probe");
          return (await response.json()) as unknown;
        } catch {
          return "failed";
        }
      });

    expect(await read()).toEqual({ served: 1 });
    expect(await read()).toEqual({ served: 2 });

    answering = false;
    expect(await read()).toBe("failed");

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

  test("opening an API address is never answered by the app shell", async ({ page, context }) => {
    await context.route(isApi, (route) =>
      route.fulfill({
        status: 200,
        contentType: "text/plain",
        headers: { "cache-control": "no-store" },
        body: "from the network",
      }),
    );
    await controlledByServiceWorker(page);

    for (const path of ["/api", "/api/", "/api/health", "/api/health?x=%F0%9F%8E%81"]) {
      await page.goto(path);
      await expect(page.locator("body")).toHaveText("from the network");
      await expect(nav(page)).toHaveCount(0);
    }
  });

  test("opening an API address offline does not show the app", async ({ page, context }) => {
    await controlledByServiceWorker(page);
    await context.setOffline(true);

    await expect(page.goto("/api/health")).rejects.toThrow();
  });

  test("the service worker script itself is never served from a cache", async ({ page }) => {
    await controlledByServiceWorker(page);

    const state = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        urls.push(...(await cache.keys()).map((request) => new URL(request.url).pathname));
      }
      return {
        updateViaCache: registration.updateViaCache,
        script: new URL(registration.active?.scriptURL ?? "/missing").pathname,
        urls,
      };
    });

    expect(state.script).not.toBe("/missing");
    expect(state.updateViaCache).not.toBe("all");
    expect(state.urls).not.toContain(state.script);
  });
});

test.describe("deep links", () => {
  test.use({ locale: "uk-UA" });

  for (const tab of tabs) {
    test(`${tab.path} opens directly with a query and a fragment`, async ({ page }) => {
      await page.goto(`${tab.path}?q=%F0%9F%8E%81&x=${"y".repeat(500)}#top`);

      await expect(heading(page, tab.title)).toBeVisible();
      await expect(nav(page).getByRole("link", { name: tab.link })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });
  }

  test("/new opens directly with a query and a fragment", async ({ page }) => {
    await page.goto("/new?q=%F0%9F%8E%81#top");
    await expect(heading(page, "Створити")).toBeVisible();
    await expect(page.getByRole("main").getByRole("button", { name: /^Бажання/ })).toBeVisible();
  });

  const unknown = [
    "/подарунки",
    "/%F0%9F%8E%81",
    "/lists/%E2%80%AE%E2%80%8B",
    "/profile/extra",
    "/people/1/2/3",
    `/new/${"x/".repeat(100)}`,
    `/${"a".repeat(4000)}`,
    `/${"й".repeat(600)}`,
    "/%3Cscript%3Ealert(1)",
  ];

  for (const path of unknown) {
    test(`unknown address ${path.slice(0, 40)} says so and leads home`, async ({ page }) => {
      const dialogs: string[] = [];
      page.on("dialog", (dialog) => {
        dialogs.push(dialog.message());
        void dialog.dismiss();
      });

      await page.goto(path);

      await expect(heading(page, "Тут нічого немає")).toBeVisible();
      await page.getByRole("link", { name: "На головну" }).click();
      await expect(heading(page, homeTitle.uk)).toBeVisible();
      expect(dialogs).toEqual([]);
    });
  }

  test("an unknown unicode address loads offline and shows the offline state", async ({
    page,
    context,
  }) => {
    await controlledByServiceWorker(page);
    await context.setOffline(true);
    await page.goto(`/подарунки/${"й".repeat(200)}`);

    await expect(heading(page, "Немає зв’язку")).toBeVisible();
    await context.setOffline(false);
    await expect(heading(page, "Тут нічого немає")).toBeVisible();
  });
});

test.describe("keyboard only", () => {
  test.use({ locale: "uk-UA" });

  test("every tab is reached with Tab in order, shows focus and opens with Enter", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(heading(page, homeTitle.uk)).toBeVisible();
    const first = nav(page).getByRole("link", { name: "Головна" });

    for (let presses = 0; presses < 10; presses++) {
      if (await first.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press("Tab");
    }

    const link = (name: string) => nav(page).getByRole("link", { name });
    const stops = [
      link("Головна"),
      link("Списки"),
      nav(page).getByRole("button", { name: "Створити" }),
      link("Дарую"),
      link("Люди"),
    ];
    for (const [index, stop] of stops.entries()) {
      if (index > 0) await page.keyboard.press("Tab");
      await expect(stop).toBeFocused();
      expect(await stop.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
    }

    await page.keyboard.press("Shift+Tab");
    await expect(nav(page).getByRole("link", { name: "Дарую" })).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL("/gifting");
    await expect(heading(page, "Я дарую")).toBeVisible();
    await expect(nav(page).getByRole("link", { name: "Дарую" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });
});

test.describe("every visible string is translated", () => {
  test.describe("in English", () => {
    test.use({ locale: "en-US", storageState: english.state });

    test("no Ukrainian text or raw key on any screen", async ({ page, context }) => {
      for (const path of screens) {
        await page.goto(path);
        // the language picker names Ukrainian in Ukrainian
        const text = (await screenText(page)).replace("Українська", "");
        expect(text, path).not.toMatch(/[\u0400-\u04FF]/);
        expect(text, path).not.toMatch(keyLike);
      }

      await context.setOffline(true);
      const offline = await screenText(page);
      expect(offline).not.toMatch(/[\u0400-\u04FF]/);
      expect(offline).not.toMatch(keyLike);
    });
  });

  test.describe("in Ukrainian", () => {
    test.use({ locale: "uk-UA" });

    test("no English text or raw key on any screen", async ({ page, context }) => {
      for (const path of screens) {
        await page.goto(path);
        // the language picker names English in English; Home greets the person by their own name
        // and shows its first letter, and so does the profile, with the address; Secret Santa is called so in both languages
        const text = (await screenText(page))
          .replace("English", "")
          .replace("Secret Santa", "")
          .replace("Alice Test", "")
          .replace(seeded.email, "")
          .replace(/^A$/gm, "");
        expect(text, path).not.toMatch(/[A-Za-z]/);
      }

      await context.setOffline(true);
      expect(await screenText(page)).not.toMatch(/[A-Za-z]/);
    });

    test("switching the language changes the whole shell at once", async ({ page }) => {
      await keepAccountLanguage(page);
      await page.goto("/profile");
      await page.getByRole("radio", { name: "English" }).check();

      await expect(heading(page, "Profile")).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("lang", "en");
      await expect(nav(page)).toHaveAttribute("aria-label", "Main menu");
      await expect(nav(page).getByRole("link", { name: "Giving" })).toBeVisible();

      await page.getByRole("radio", { name: "Українська" }).check();
      await expect(heading(page, "Профіль")).toBeVisible();
      await expect(nav(page)).toHaveAttribute("aria-label", "Головне меню");
    });
  });
});
