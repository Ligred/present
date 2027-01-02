import { expect, type Locator, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { localSupabase } from "./local-supabase.js";

export const seeded = { email: "alice@example.test", password: "local-test-password" };
/** Signed in by the setup, like `seeded`, and in English. */
export const english = {
  email: "carol@example.test",
  state: "e2e/test-results/signed-in-english.json",
};
export const newEmail = () => `e2e-${randomUUID()}@example.test`;

/** The newest 6-digit code the local mail catcher holds for an address. */
export async function emailCode(email: string, after = 0): Promise<string> {
  const { mailUrl } = localSupabase();
  let code = "";
  await expect
    .poll(async () => {
      const search = await fetch(`${mailUrl}/api/v1/search?query=to:${email}`);
      const { messages } = (await search.json()) as {
        messages: { ID: string; Created: string }[];
      };
      const latest = messages[0];
      if (!latest || Date.parse(latest.Created) <= after) return false;
      const message = await fetch(`${mailUrl}/api/v1/message/${latest.ID}`);
      const { Text } = (await message.json()) as { Text: string };
      code = /\b\d{6}\b/.exec(Text)?.[0] ?? "";
      return code !== "";
    })
    .toBe(true);
  return code;
}

/** For a test on a shared account: the language it chooses stays in its own browser. */
export const keepAccountLanguage = (page: Page) =>
  page.route("**/api/me", (route) =>
    route.request().method() === "PATCH" ? route.abort() : route.continue(),
  );

/** Signs in from the welcome screen, or from the form that a list or an invitation opens. */
export async function signIn(page: Page, email: string, password: string) {
  const first = page.getByRole("button", { name: "Увійти з поштою" });
  const field = page.getByLabel("Пошта");
  await expect(first.or(field)).toBeVisible();
  if (await first.isVisible()) await first.click();
  await field.fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
}

/** The same button is on the welcome screen and in the form for signing in. */
export async function register(page: Page, email: string, password: string, name = "Оля") {
  await page.getByRole("button", { name: "Створити акаунт" }).click();
  await page.getByLabel("Як тебе звати").fill(name);
  await page.getByLabel("Пошта").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Отримати код" }).click();
  await expect(page.getByRole("heading", { name: "Перевір пошту" })).toBeVisible();
}

/** A field that was refused says why, to the ear too, and has the keyboard. */
export async function expectRefusedField(field: Locator, why: string) {
  await expect(field).toHaveAccessibleDescription(why);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
}
export const wrongPassword = "Пошта або пароль не підходять";
export const wrongCode = "Код не підійшов або застарів. Надішли новий.";

/** From the profile, which asks first. */
export async function signOut(page: Page) {
  await page.goto("/profile");
  await page.getByRole("button", { name: "Вийти" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Вийти" }).click();
  await expect(page.getByRole("button", { name: "Увійти з поштою" })).toBeVisible();
}

/** The boxes of the emailed code are one field. */
export const codeField = (page: Page) => page.getByLabel("Код", { exact: true });

export async function confirm(page: Page, code: string) {
  await codeField(page).fill(code);
  await page.getByRole("button", { name: "Підтвердити" }).click();
}

/** Of whoever is made without a screen. */
export const password = "a-password-123";
// the token Cloudflare's always-pass test keys produce and accept
const captchaToken = `${"X".repeat(4)}.DUMMY.TOKEN.${"X".repeat(4)}`;

export interface Session {
  access_token: string;
  refresh_token: string;
  user: { id: string };
}

/** A call to the local auth server, made the way the browser's client makes it. */
export function authServer(method: string, path: string, body: object, token?: string) {
  const { url, publishableKey } = localSupabase();
  return fetch(`${url}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: publishableKey,
      "content-type": "application/json",
      ...(token && { authorization: `Bearer ${token}` }),
    },
    // the client sends the CAPTCHA token with every POST; the server checks it where it applies
    body: JSON.stringify(
      method === "POST" ? { ...body, gotrue_meta_security: { captcha_token: captchaToken } } : body,
    ),
  });
}

export async function session(response: Response): Promise<Session> {
  expect(response.status).toBe(200);
  return (await response.json()) as Session;
}

/** A confirmed account, signed in by email. */
export async function accountSession(name: string) {
  const email = newEmail();
  const signedUp = await authServer("POST", "signup", { email, password, data: { name } });
  expect(signedUp.status).toBe(200);
  const token = await emailCode(email);
  const verified = await authServer("POST", "verify", { type: "email", email, token });
  return { email, session: await session(verified) };
}
