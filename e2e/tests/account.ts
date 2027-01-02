import { expect, type Page } from "@playwright/test";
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

export async function signIn(page: Page, email: string, password: string) {
  await page.getByRole("button", { name: "Увійти з поштою" }).click();
  await page.getByLabel("Пошта").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Увійти", exact: true }).click();
}

export async function register(page: Page, email: string, password: string, name = "Оля") {
  await page.getByRole("button", { name: "Увійти з поштою" }).click();
  await page.getByRole("button", { name: "Створити акаунт" }).click();
  await page.getByLabel("Ім’я").fill(name);
  await page.getByLabel("Пошта").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Зареєструватися" }).click();
  await expect(page.getByRole("heading", { name: "Код із листа" })).toBeVisible();
}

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
