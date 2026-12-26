import { expect, test, type Page } from "@playwright/test";
import { confirm, emailCode, newEmail, register, seeded, signIn } from "./account.js";
import { homeTitle } from "./home-title.js";

test.use({ locale: "uk-UA" });

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });
const wrongCode = "Код не підійшов або застарів.";

const hostileReturns = [
  "//evil.example",
  "///evil.example",
  "https://evil.example",
  "/\\evil.example",
  "\\\\evil.example",
  "/\t/evil.example",
  "/.//evil.example",
  "/a/..//evil.example",
  `/${encodeURIComponent("//evil.example")}`,
  `"//evil.example"`,
  "javascript:alert(document.domain)",
];

/** Fails the test on any dialog, the sign that a javascript: address ran. */
function watchDialogs(page: Page) {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  return dialogs;
}

test.describe("a signed-in person sent to the sign-in screen with a hostile return address", () => {
  for (const value of hostileReturns) {
    test(`stays in the app for ${JSON.stringify(value)}`, async ({ page, baseURL }) => {
      const dialogs = watchDialogs(page);

      await page.goto(`/welcome?return=${encodeURIComponent(value)}`);

      await expect(page).not.toHaveURL(/\/welcome/);
      expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "").origin);
      await expect(page.getByRole("navigation")).toBeVisible();
      expect(dialogs).toEqual([]);
    });
  }
});

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("an absolute return address is ignored after signing in", async ({ page, baseURL }) => {
    const dialogs = watchDialogs(page);
    await page.goto(`/welcome?return=${encodeURIComponent("https://evil.example/lists")}`);

    await signIn(page, seeded.email, seeded.password);

    await expect(heading(page, homeTitle.uk)).toBeVisible();
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "").origin);
    expect(dialogs).toEqual([]);
  });

  test("a code sent to another address is refused", async ({ page }) => {
    const first = newEmail();
    const second = newEmail();
    await page.goto("/");
    await register(page, first, "first-password-1");
    const firstCode = await emailCode(first);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/welcome");
    await register(page, second, "second-password-2");

    await confirm(page, firstCode);

    await expect(page.getByRole("alert")).toHaveText(wrongCode);
    await expect(heading(page, "Код із листа")).toBeVisible();
    await confirm(page, await emailCode(second));
    await expect(heading(page, homeTitle.uk)).toBeVisible();
  });

  test("a code replaced by a newer one is refused", async ({ page }) => {
    const email = newEmail();
    await page.goto("/");
    await register(page, email, "first-password-1");
    const oldCode = await emailCode(email);
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/welcome");
    // the auth server sends at most one email a second to an address
    await page.waitForTimeout(1100);
    const sentBefore = Date.now();
    await register(page, email, "first-password-1");
    const newCode = await emailCode(email, sentBefore);
    test.skip(newCode === oldCode, "the auth server drew the same code twice");

    await confirm(page, oldCode);

    await expect(page.getByRole("alert")).toHaveText(wrongCode);
    await confirm(page, newCode);
    await expect(heading(page, homeTitle.uk)).toBeVisible();
  });

  test("a wrong code several times in a row is refused each time", async ({ page }) => {
    const email = newEmail();
    await page.goto("/");
    await register(page, email, "first-password-1");
    const code = await emailCode(email);

    for (const guess of ["000000", "999999", "123456"].filter((value) => value !== code)) {
      await confirm(page, guess);
      await expect(page.getByRole("alert")).toHaveText(wrongCode);
      await expect(heading(page, "Код із листа")).toBeVisible();
    }
    await confirm(page, code);
    await expect(heading(page, homeTitle.uk)).toBeVisible();
  });
});
