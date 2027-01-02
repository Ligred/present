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
  wrongPassword,
} from "./account.js";
import { localSupabase } from "./local-supabase.js";
import { homeTitle } from "./home-title.js";

// T006 acceptance: US1 scenarios 2 and 4, a repeated registration confirmed after a reload,
// and an unconfirmed email refused by the auth server itself.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });

async function signOut(page: Page) {
  await page.goto("/profile");
  await page.getByRole("button", { name: "Вийти" }).click();
  await expect(page.getByRole("button", { name: "Увійти з поштою" })).toBeVisible();
}

async function expectOnlyPassword(page: Page, email: string, wrong: string, right: string) {
  await signIn(page, email, wrong);
  await expectRefusedField(page.getByLabel("Пароль"), wrongPassword);
  await page.getByLabel("Пароль").fill(right);
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
  await expect(heading(page, homeTitle.uk)).toBeVisible();
}

// the token Cloudflare's always-pass test keys produce and accept
const captchaToken = `${"X".repeat(4)}.DUMMY.TOKEN.${"X".repeat(4)}`;

async function authServer(path: string, body: Record<string, unknown>) {
  const { url, publishableKey } = localSupabase();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: publishableKey, "content-type": "application/json" },
    body: JSON.stringify({ ...body, gotrue_meta_security: { captcha_token: captchaToken } }),
  });
  return {
    status: response.status,
    body: (await response.json()) as { error_code?: string; access_token?: string },
  };
}

test.describe("US1.2: register, confirm by code, sign in, reset", () => {
  test("a confirmed registration can sign in again with its password", async ({ page }) => {
    const email = newEmail();
    await page.goto("/");
    await register(page, email, "first-password-1");
    const code = await emailCode(email);
    expect(code).toMatch(/^\d{6}$/);
    await confirm(page, code);
    await expect(heading(page, homeTitle.uk)).toBeVisible();

    await signOut(page);
    await signIn(page, email, "first-password-1");

    await expect(heading(page, homeTitle.uk)).toBeVisible();
  });

  test("a forgotten password is reset by code and only the new one works", async ({ page }) => {
    const email = newEmail();
    await page.goto("/");
    await register(page, email, "first-password-1");
    await confirm(page, await emailCode(email));
    await expect(heading(page, homeTitle.uk)).toBeVisible();
    await signOut(page);

    await page.getByRole("button", { name: "Увійти з поштою" }).click();
    await page.getByRole("button", { name: "Не пам’ятаю пароль" }).click();
    await page.getByLabel("Пошта").fill(email);
    // the auth server sends at most one email a second to an address
    await page.waitForTimeout(1100);
    const sentBefore = Date.now();
    await page.getByRole("button", { name: "Надіслати код" }).click();
    await codeField(page).fill(await emailCode(email, sentBefore));
    await page.getByLabel("Новий пароль").fill("third-password-3");
    await page.getByRole("button", { name: "Зберегти й увійти" }).click();
    await expect(heading(page, homeTitle.uk)).toBeVisible();

    await signOut(page);
    await expectOnlyPassword(page, email, "first-password-1", "third-password-3");
  });
});

test.describe("US1.4: back to the opened link after signing in", () => {
  test("a link with a token in its fragment survives signing in", async ({ page }) => {
    await page.goto("/people?from=invite#invite-token");
    await expect(page).toHaveURL(/\/welcome\?return=/);

    await signIn(page, seeded.email, seeded.password);

    await expect(page).toHaveURL("/people?from=invite#invite-token");
    await expect(heading(page, "Люди")).toBeVisible();
  });

  test("a link survives registering and confirming by code", async ({ page }) => {
    const email = newEmail();
    await page.goto("/lists#share-token");
    await expect(page).toHaveURL(/\/welcome\?return=/);

    await register(page, email, "first-password-1");
    await confirm(page, await emailCode(email));

    await expect(page).toHaveURL("/lists#share-token");
    await expect(heading(page, "Мої списки")).toBeVisible();
  });
});

test("registering twice and confirming after a reload leaves only the second password", async ({
  page,
}) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "first-password-1");
  await page.evaluate(() => sessionStorage.clear());
  await page.goto("/welcome");
  await page.waitForTimeout(1100);
  const sentBefore = Date.now();
  await register(page, email, "second-password-2");

  // the person reads their mail in another app and the page reloads meanwhile
  await page.reload();
  await expect(heading(page, "Перевір пошту")).toBeVisible();
  // the password is not kept across a reload, so the code step asks for it again
  await page.getByLabel("Пароль").fill("second-password-2");
  await confirm(page, await emailCode(email, sentBefore));
  await expect(heading(page, homeTitle.uk)).toBeVisible();

  await signOut(page);
  await expectOnlyPassword(page, email, "first-password-1", "second-password-2");
});

test("the auth server refuses a password sign-in for an unconfirmed email", async () => {
  const email = newEmail();
  const signUp = await authServer("signup", { email, password: "first-password-1" });
  expect(signUp.status).toBe(200);
  expect(signUp.body.access_token).toBeUndefined();

  const refused = await authServer("token?grant_type=password", {
    email,
    password: "first-password-1",
  });

  expect(refused.status).toBe(400);
  expect(refused.body.error_code).toBe("email_not_confirmed");
  expect(refused.body.access_token).toBeUndefined();
});
