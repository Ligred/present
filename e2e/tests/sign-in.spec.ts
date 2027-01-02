import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import {
  codeField,
  confirm,
  emailCode,
  expectRefusedField,
  newEmail,
  register,
  seeded,
  signIn,
  signOut,
  wrongCode,
  wrongPassword,
} from "./account.js";
import { homeTitle } from "./home-title.js";
import { birthday, editProfile, expectTold, picture } from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });

test("a signed-out visitor is asked to sign in and then returns to the link", async ({ page }) => {
  await page.goto("/gifting");
  await expect(page).toHaveURL(/\/welcome\?return=%2Fgifting/);

  await signIn(page, seeded.email, seeded.password);

  await expect(page).toHaveURL("/gifting");
  await expect(heading(page, "Я дарую")).toBeVisible();
});

test("a return address outside the app is ignored", async ({ page }) => {
  await page.goto("/welcome?return=%2F%2Fevil.example");
  await signIn(page, seeded.email, seeded.password);

  await expect(heading(page, homeTitle.uk)).toBeVisible();
  expect(new URL(page.url()).hostname).toBe("localhost");
});

test("a wrong password says so", async ({ page }) => {
  await page.goto("/");
  await signIn(page, seeded.email, "not-the-password");

  await expectRefusedField(page.getByLabel("Пароль"), wrongPassword);
});

test("registration asks for the emailed code and creates a profile", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1", "Оля");

  await confirm(page, "000000");
  await expectRefusedField(codeField(page), wrongCode);
  await confirm(page, await emailCode(email));

  await expect(heading(page, homeTitle.uk)).toBeVisible();
  await editProfile(page);
  await expect(page.getByLabel("Ім’я", { exact: true })).toHaveValue("Оля");
  await page.keyboard.press("Escape");
  await expect(page.getByText(email)).toBeVisible();
});

test("an unconfirmed email cannot sign in", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");

  await page.goto("/welcome");
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await signIn(page, email, "first-password-1");

  await expect(heading(page, "Перевір пошту")).toBeVisible();
});

test("after registering twice only the second password works", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/welcome");
  // the auth server sends at most one email a second to an address
  await page.waitForTimeout(1100);
  const sentBefore = Date.now();
  await register(page, email, "second-password-2");
  await confirm(page, await emailCode(email, sentBefore));
  await expect(heading(page, homeTitle.uk)).toBeVisible();

  await signOut(page);
  await signIn(page, email, "first-password-1");
  await expectRefusedField(page.getByLabel("Пароль"), wrongPassword);
  await page.getByLabel("Пароль").fill("second-password-2");
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  await expect(page).not.toHaveURL(/welcome/);
});

test("a password reset sets a new password and ends other sessions", async ({ page, browser }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await confirm(page, await emailCode(email));
  await expect(heading(page, homeTitle.uk)).toBeVisible();

  const other = await browser.newContext({ locale: "uk-UA" });
  const second = await other.newPage();
  await second.goto("/welcome");
  await second.getByRole("button", { name: "Увійти з поштою" }).click();
  await second.getByRole("button", { name: "Не пам’ятаю пароль" }).click();
  await second.getByLabel("Пошта").fill(email);
  await page.waitForTimeout(1100);
  const sentBefore = Date.now();
  await second.getByRole("button", { name: "Надіслати код" }).click();
  await codeField(second).fill(await emailCode(email, sentBefore));
  await second.getByLabel("Новий пароль").fill("third-password-3");
  await second.getByRole("button", { name: "Зберегти й увійти" }).click();
  await expect(heading(second, homeTitle.uk)).toBeVisible();

  // the first browser still holds an access token, but its session is gone
  const refreshed = await page.evaluate(async () => {
    const key = Object.keys(localStorage).find((name) => name.endsWith("-auth-token")) ?? "";
    return JSON.parse(localStorage.getItem(key) ?? "{}") as { refresh_token?: string };
  });
  const { localSupabase } = await import("./local-supabase.js");
  const { url, publishableKey } = localSupabase();
  const response = await fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: publishableKey, "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: refreshed.refresh_token }),
  });
  expect(response.status).toBe(400);
  await other.close();
});

test("a birthday can be added and cleared, and signing out forgets the person", async ({
  page,
}) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await confirm(page, await emailCode(email));
  await expect(heading(page, homeTitle.uk)).toBeVisible();
  const save = page.getByRole("button", { name: "Зберегти", exact: true });
  await editProfile(page);
  await birthday(page, "День").selectOption("29");
  await birthday(page, "Місяць").selectOption("2");
  await save.click();
  await expectTold(page, "Збережено");
  await editProfile(page);
  await expect(birthday(page, "День")).toHaveValue("29");

  // it only empties the fields; what is kept changes with the rest of the form
  await page.getByRole("button", { name: "Прибрати дату" }).click();
  await expect(birthday(page, "День")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Прибрати дату" })).toHaveCount(0);
  await save.click();
  await expectTold(page, "Збережено");
  await editProfile(page);
  await expect(birthday(page, "День")).toHaveValue("");

  await signOut(page);
  await page.goto("/profile");
  await expect(page).toHaveURL(/welcome/);
});

test("the entry screens pass axe", async ({ page }) => {
  await page.goto("/welcome");
  const check = async () => {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .exclude("iframe")
      .analyze();
    expect(violations).toEqual([]);
  };
  await check();
  await page.getByRole("button", { name: "Увійти з поштою" }).click();
  await check();
});

test("an unconfirmed email gets a code on sign-in and can ask for another", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/welcome");
  await page.waitForTimeout(1100);

  const atSignIn = Date.now();
  await signIn(page, email, "first-password-1");
  await expect(heading(page, "Перевір пошту")).toBeFocused();
  await emailCode(email, atSignIn);

  await page.waitForTimeout(1100);
  const atResend = Date.now();
  await page.getByRole("button", { name: "Надіслати ще раз" }).click();
  await expectTold(page, "Новий код надіслано");
  await confirm(page, await emailCode(email, atResend));

  await expect(heading(page, homeTitle.uk)).toBeVisible();
});

test("a code step resumed after a reload asks for the password again", async ({ page }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/welcome");
  await page.waitForTimeout(1100);
  const sentBefore = Date.now();
  await register(page, email, "second-password-2");
  await page.reload();

  await page.getByLabel("Пароль").fill("second-password-2");
  await confirm(page, await emailCode(email, sentBefore));
  await expect(heading(page, homeTitle.uk)).toBeVisible();

  await signOut(page);
  await expect(page).toHaveURL("/welcome");
  await signIn(page, email, "first-password-1");
  await expectRefusedField(page.getByLabel("Пароль"), wrongPassword);
  await page.getByLabel("Пароль").fill("second-password-2");
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  await expect(heading(page, homeTitle.uk)).toBeVisible();
});

test("registering with a taken address leads to signing in", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Увійти з поштою" }).click();
  await page.getByRole("button", { name: "Створити акаунт" }).click();
  await page.getByLabel("Як тебе звати").fill("Аліса");
  await page.getByLabel("Пошта").fill(seeded.email);
  await page.getByLabel("Пароль").fill("another-password-1");
  await page.getByRole("button", { name: "Отримати код" }).click();

  await expect(heading(page, "З поверненням")).toBeVisible();
  await expect(page.getByRole("alert")).toHaveText(
    "Можливо, акаунт уже є. Увійди або віднови пароль.",
  );
  await expect(page.getByLabel("Пошта")).toHaveValue(seeded.email);
  await picture(page, "sign-in-taken");
  await page.getByLabel("Пароль").fill(seeded.password);
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  await expect(heading(page, homeTitle.uk)).toBeVisible();
});

test("signing out is for one device, and works when the server fails (#32)", async ({
  page,
  browser,
}) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await confirm(page, await emailCode(email));
  await expect(heading(page, homeTitle.uk)).toBeVisible();
  const other = await browser.newContext({
    locale: "uk-UA",
    storageState: { cookies: [], origins: [] },
  });
  const phone = await other.newPage();
  await phone.goto("/");
  await signIn(phone, email, "first-password-1");
  await expect(heading(phone, homeTitle.uk)).toBeVisible();

  await signOut(page);
  // the token of the phone is over, so it has to be renewed
  await phone.evaluate(() => {
    for (const key of Object.keys(localStorage).filter((name) => name.startsWith("sb-"))) {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null") as object;
      localStorage.setItem(key, JSON.stringify({ ...stored, expires_at: 1 }));
    }
  });
  const renewed = phone.waitForResponse("**/auth/v1/token?grant_type=refresh_token");
  await phone.reload();
  expect((await renewed).status()).toBe(200);
  await expect(heading(phone, homeTitle.uk)).toBeVisible();

  await phone.route("**/auth/v1/logout**", (route) =>
    route.fulfill({ status: 500, headers: { "access-control-allow-origin": "*" }, json: {} }),
  );
  await signOut(phone);
  await phone.goto("/profile");
  await expect(phone).toHaveURL(/welcome/);
  await other.close();
});
