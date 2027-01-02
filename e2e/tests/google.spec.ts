import { expect, test, type Browser, type Page } from "@playwright/test";
import { accountSession, authServer, emailCode, newEmail, session } from "./account.js";
import {
  accessToken,
  addWish,
  bothThemes,
  button,
  dialog,
  expectTold,
  heading,
  newList,
  signUp,
  visitor,
} from "./people.js";

// #51: the app built with Google switched on. Google and the part of the sign-in server that talks
// to it are stood in for; the sessions are real ones.

const origin = "http://localhost:4174";
test.use({ baseURL: origin, locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const cors = { "access-control-allow-origin": "*" };

/**
 * A page in place of Google's, which leads back with the answer that is chosen on it, and what the
 * sign-in server gives for that answer. Returns every address that was opened outside of the app.
 */
async function standInForGoogle(page: Page, whose: () => Promise<object>) {
  const outside: string[] = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(origin)) outside.push(request.url());
  });
  await page.route(/\/auth\/v1\/user\/identities\/authorize\?/, (route) => {
    const url = route.request().url().replace("/user/identities", "");
    return route.fulfill({ headers: cors, json: { url } });
  });
  await page.route(/\/auth\/v1\/authorize\?/, (route) => {
    const back = new URL(route.request().url()).searchParams.get("redirect_to") ?? "";
    expect(back).toBe(`${origin}/google`);
    const answers = {
      Allow: "code=one-time",
      Cancel: "error=access_denied&amp;error_description=No",
      Taken: "error=invalid_request&amp;error_code=identity_already_exists",
    };
    const links = Object.entries(answers).map(
      ([name, answer]) => `<p><a href="${back}?${answer}">${name}</a></p>`,
    );
    return route.fulfill({ contentType: "text/html", body: links.join("") });
  });
  await page.route(/\/auth\/v1\/token\?grant_type=pkce/, async (route) =>
    route.fulfill({ headers: cors, json: await whose() }),
  );
  return outside;
}

async function atGoogle(page: Page, way: string, answer: "Allow" | "Cancel" | "Taken") {
  await button(page, way).click();
  await page.getByRole("link", { name: answer }).click();
}

const withGoogle = "Продовжити з Google";
const cancelled = "Вхід із Google скасовано. Нічого не змінилося.";

/** A link to a group of Оля. */
async function invitation(owner: Page) {
  await owner.goto("/");
  await signUp(owner, "Оля");
  await owner.goto("/people");
  await button(owner, "Нова група").click();
  await owner.getByLabel("Назва").fill("Сім’я");
  await owner.getByRole("radio", { name: "Дім" }).check();
  await dialog(owner).getByRole("button", { name: "Створити групу" }).click();
  await button(owner, "Запросити").click();
  await expect(dialog(owner)).toContainText("з Google, поштою або як гість");
  await button(owner, "Створити посилання").click();
  return owner.getByLabel("Посилання", { exact: true }).inputValue();
}

test("an invitation waits while somebody is at Google, and its token stays here", async ({
  page,
  browser,
}) => {
  const link = await invitation(page);
  const { email, session: theirs } = await accountSession("Андрій");
  const friend = await visitor(browser);
  const outside = await standInForGoogle(friend, async () => theirs);

  await friend.goto(link);
  await atGoogle(friend, withGoogle, "Cancel");
  await expect(friend.getByRole("alert")).toHaveText(cancelled);
  await expect(friend).toHaveURL(link);
  await expect(heading(friend, "Оля кличе до групи «Сім’я»")).toBeVisible();
  await bothThemes(friend, "google-cancelled");

  await atGoogle(friend, withGoogle, "Allow");
  await expect(friend.getByText(`Твій акаунт: ${email}`)).toBeVisible();
  await expect(friend).toHaveURL(link);
  expect(outside.join(" ")).toContain("/authorize?");
  expect(outside.join(" ")).not.toContain(new URL(link).hash.slice(1));
  await button(friend, "Приєднатися").click();
  await expect(heading(friend, "🏡 Сім’я")).toBeVisible();
});

test("a list opened by its link is there again after Google", async ({ page, browser }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await addWish(page, "Плед");
  await button(page, "Поділитися").click();
  await button(page, "Зробити доступним").click();
  const link = await page.getByLabel("Посилання", { exact: true }).inputValue();

  const { session: theirs } = await accountSession("Перехожий");
  const reader = await visitor(browser);
  await standInForGoogle(reader, async () => theirs);
  await reader.goto(link);
  await button(reader, /Плед/).click();
  await atGoogle(reader, withGoogle, "Cancel");
  await expect(heading(reader, "З поверненням")).toBeVisible();
  await expect(reader.getByRole("alert")).toHaveText(cancelled);
  await button(reader, "Назад").click();
  await expect(reader).toHaveURL(link);
  await button(reader, /Плед/).click();
  await atGoogle(reader, withGoogle, "Allow");
  await expect(reader.getByText("Ти тут за посиланням.")).toBeVisible();
  await expect(button(reader, /Плед/)).toBeVisible();
});

/** A guest in a group of Оля, with the ways to an account open on their profile. */
async function guestOnTheWay(owner: Page, browser: Browser, whose: (guest: Page) => object) {
  const link = await invitation(owner);
  const guest = await visitor(browser);
  await standInForGoogle(guest, async () => whose(guest));
  await guest.goto(link);
  await button(guest, "Зайти як гість").click();
  await guest.getByLabel("Ім’я").fill("Дід Василь");
  await button(guest, "Приєднатися").click();
  await expect(heading(guest, "🏡 Сім’я")).toBeVisible();
  await guest.goto("/profile");
  await button(guest, "Створити").click();
  await expect(button(guest, "Додати Google")).toBeVisible();
  return guest;
}

/** The session of a guest whose account has become a full one, as adding Google makes it. */
async function fullSessionOf(guest: Page, email: string) {
  const asked = await authServer("PUT", "user", { email }, await accessToken(guest));
  expect(asked.status).toBe(200);
  const token = await emailCode(email);
  return session(await authServer("POST", "verify", { type: "email_change", email, token }));
}

test("a guest adds Google and keeps everything (US8.5)", async ({ page, browser }) => {
  const email = newEmail();
  const guest = await guestOnTheWay(page, browser, (who) => fullSessionOf(who, email));

  await atGoogle(guest, "Додати Google", "Cancel");
  await expect(dialog(guest).getByRole("alert")).toHaveText(cancelled);
  await atGoogle(guest, "Додати Google", "Allow");
  await expectTold(guest, "Акаунт створено. Усе на місці");
  await expect(guest.getByText(email)).toBeVisible();
  await guest.reload();
  await expect(guest.getByText(email)).toBeVisible();
  await expect(dialog(guest)).toHaveCount(0);
  await guest.goto("/people");
  await expect(guest.getByRole("link", { name: /Сім’я \d+ люд/ })).toBeVisible();
});

test("a guest whose Google has an account here is told so, and moves into it (US8.6)", async ({
  page,
  browser,
}) => {
  const { email, session: theirs } = await accountSession("Андрій");
  const guest = await guestOnTheWay(page, browser, () => theirs);

  await atGoogle(guest, "Додати Google", "Taken");
  await expect(dialog(guest)).toContainText("Такий акаунт уже є.");
  await expect(dialog(guest)).toContainText("Гостя буде видалено.");
  await bothThemes(guest, "google-taken");
  // nothing changes before they say so
  await guest.reload();
  await expect(dialog(guest)).toContainText("Такий акаунт уже є.");
  await atGoogle(guest, "Увійти з Google й перенести", "Allow");
  await expectTold(guest, "Перенесено у твій акаунт");
  await expect(guest.getByText(email)).toBeVisible();
  await expect(dialog(guest)).toHaveCount(0);
  await guest.goto("/people");
  await expect(guest.getByRole("link", { name: /Сім’я \d+ люд/ })).toBeVisible();
});
