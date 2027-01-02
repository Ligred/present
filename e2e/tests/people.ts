import AxeBuilder from "@axe-core/playwright";
import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { codeField, confirm, emailCode, newEmail, register } from "./account.js";

// What several journeys do on the way to their own subject.

export const heading = (page: Page, name: string, level = 1) =>
  page.getByRole("heading", { level, name, exact: true });
export const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", typeof name === "string" ? { name, exact: true } : { name });
export const dialog = (page: Page) => page.getByRole("dialog");
/** One of a few in a row: a view, or a value in a form. */
export const chip = (page: Page, name: string | RegExp) =>
  page.getByRole("radio", typeof name === "string" ? { name, exact: true } : { name });

/** A field whose value is chosen in a sheet of its own. */
export const picker = (page: Page, field: string) =>
  button(page, new RegExp(`^${field}`)).and(page.locator("[aria-haspopup=dialog]"));

async function pick(page: Page, field: string, choose: (sheet: Locator) => Promise<void>) {
  await picker(page, field).click();
  const sheet = page.getByRole("dialog", { name: field, exact: true });
  await choose(sheet);
  await sheet.getByRole("button", { name: "Готово" }).click();
  await expect(sheet).toHaveCount(0);
}

/** Chooses the day of an event, such as 2026-12-31, in the calendar. */
export const pickDay = (page: Page, date: string) =>
  pick(page, "Коли", async (sheet) => {
    const months = (day: string) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7));
    const shown = await sheet.locator("[data-value]").first().getAttribute("data-value");
    for (let left = months(date) - months(shown ?? date); left > 0; left -= 1) {
      await sheet.getByRole("button", { name: "Наступний місяць" }).click();
    }
    await sheet.locator(`[data-value="${date}"]`).click();
  });

/** Ticks people, or groups, in the sheet of their field. */
export const pickNames = (page: Page, field: "Кого кличемо" | "Хто саме", ...names: string[]) =>
  pick(page, field, async (sheet) => {
    for (const name of names) await sheet.getByRole("checkbox", { name }).check();
  });

/** Chooses the list of a wish in the sheet of its field. */
export const pickList = (page: Page, title: string) =>
  pick(page, "Список", (sheet) => sheet.getByRole("radio", { name: title }).check());

/** Opens what a row of the profile changes. */
export const openSetting = (page: Page, row: string) => button(page, new RegExp(`^${row}`)).click();

export async function editProfile(page: Page) {
  await page.goto("/profile");
  await openSetting(page, "Ім’я та фото");
}

/** One half of a birthday, in the profile. */
export const birthday = (page: Page, part: "День" | "Місяць") =>
  page.getByRole("combobox", { name: part, exact: true });

/** Chooses a theme or a language on the profile, which applies at once. */
export async function setPreference(page: Page, row: string, value: string) {
  await openSetting(page, row);
  await chip(page, value).check();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
}

export async function signUp(page: Page, name: string) {
  const email = newEmail();
  await register(page, email, "a-password-123", name);
  await confirm(page, await emailCode(email));
  await expect(codeField(page)).toHaveCount(0);
}

let visitors = 0;

/**
 * Another person in their own browser profile and at their own address, because opening
 * invites is limited per address.
 */
export async function visitor(browser: Browser, locale = "uk-UA") {
  const context = await browser.newContext({
    locale,
    storageState: { cookies: [], origins: [] },
  });
  visitors += 1;
  const address = `10.0.${process.pid % 256}.${visitors % 256}`;
  await context.route("**/api/invites/preview", (route) =>
    route.continue({
      headers: { ...route.request().headers(), "x-vercel-forwarded-for": address },
    }),
  );
  return context.newPage();
}

export async function newList(page: Page, title: string, audience?: string) {
  await page.goto("/lists");
  // the first one is made from the middle of the screen
  await button(page, /^(Новий|Створити) список$/).click();
  await page.getByLabel("Назва").fill(title);
  await button(page, "Далі: хто бачить").click();
  if (audience) await dialog(page).getByRole("radio", { name: audience }).check();
  await dialog(page).getByRole("button", { name: "Створити список" }).click();
  await expect(heading(page, title)).toBeVisible();
}

/** Opens the whole form of a new wish, past the question for a link. */
export async function wishByHand(page: Page) {
  await button(page, "Додати бажання").click();
  await button(page, "Додати вручну").click();
}

export async function addWish(page: Page, title: string, fill?: (form: Page) => Promise<void>) {
  await wishByHand(page);
  await page.getByLabel("Назва").fill(title);
  await fill?.(page);
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
}

/** A group with a second person in it, who is then connected to the first. */
export async function befriend(page: Page, friend: Page, name: string) {
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill("Сім’я");
  await page.getByRole("radio", { name: "Дім" }).check();
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  await friend.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  await button(friend, "Увійти або зареєструватись").click();
  await signUp(friend, name);
  await button(friend, "Приєднатися").click();
  await expect(heading(friend, "🏡 Сім’я")).toBeVisible();
}

/** What takes back an invite; each is named after whose link it is. */
export const revoking = (page: Page) => button(page, /^Відкликати «/);

export const openList = async (reader: Page) => {
  await reader.goto("/people");
  await reader.getByRole("link", { name: /Оля/ }).click();
  await expect(heading(reader, "Список: Оля")).toBeVisible();
};

/** An owner with a list, and two friends from the same group who can read it. */
export async function party(owner: Page, browser: Browser) {
  await owner.goto("/");
  await signUp(owner, "Оля");
  const [first, second] = [await visitor(browser), await visitor(browser)];
  await befriend(owner, first, "Андрій");
  await owner.goto("/people");
  await owner.getByRole("link", { name: /Сім’я \d+ люд/ }).click();
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  await second.goto(await owner.getByLabel("Посилання", { exact: true }).inputValue());
  await button(second, "Увійти або зареєструватись").click();
  await signUp(second, "Ірина");
  await button(second, "Приєднатися").click();
  await expect(heading(second, "🏡 Сім’я")).toBeVisible();
  await newList(owner, "Мої бажання");
  return { first, second };
}

/** What proves who is signed in on the page. */
export const accessToken = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith("-auth-token")) ?? "";
    return (JSON.parse(localStorage.getItem(key) ?? "{}") as { access_token?: string })
      .access_token;
  });

/** A call to the API as whoever is signed in on the page. */
export async function call(page: Page, method: string, path: string, data?: object) {
  const headers = { authorization: `Bearer ${await accessToken(page)}` };
  const answer = await page.request.fetch(`/api/${path}`, { method, headers, data });
  expect(answer.ok(), `${method} ${path}: ${await answer.text()}`).toBe(true);
  return JSON.parse((await answer.text()) || "{}") as { id: string; token: string };
}

/** The closed card of a drawn Secret Santa. */
export const santaCard = (page: Page) => button(page, /^Кому ти даруєш\?/);

/** Closes a sheet by its cross, and waits until it has slid away. */
export async function closeSheet(page: Page, name = "Закрити") {
  // the one before it may still be going
  await expect(dialog(page)).toHaveCount(1);
  await button(page, name).click();
  await expect(dialog(page)).toHaveCount(0);
}

/** Waits until nothing moves but what never stops; a sheet fades in without motion too. */
const stillness = (page: Page) =>
  page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        ({ effect, playState }) =>
          playState === "finished" || effect?.getComputedTiming().iterations === Infinity,
      ),
  );

/** Presses on something, pulls it far down and lets go. */
export async function pullDown(page: Page, what: Locator) {
  // one that is still coming in does not let itself be pulled
  await stillness(page);
  await what.click({ trial: true });
  const box = await what.boundingBox();
  if (!box) throw new Error("nothing to pull");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  // a hand sets out from there: a first step right into the form would be a pull at the form
  await page.mouse.move(x, y + 6);
  await page.mouse.move(x, Math.min(y + 600, 830), { steps: 12 });
  await page.mouse.up();
}

/** A picture of a screen; CI keeps them with the run. */
export const picture = (page: Page, name: string) =>
  page.screenshot({ path: `e2e/test-results/screens/${name}.png`, animations: "disabled" });

export const expectNoSidewaysScroll = async (page: Page) =>
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    page.url(),
  ).toBeLessThanOrEqual(0);

export async function expectNoViolations(page: Page) {
  await stillness(page);
  // one motion can start when another ends
  await page.waitForTimeout(100);
  await stillness(page);
  // what scrolls in a sheet under another one is out of reach, and axe asks for a way into it
  const above = '[role="dialog"]';
  const { violations } = await new AxeBuilder({ page })
    .exclude(`.overflow-y-auto:has(~ div ${above})`)
    .exclude(`div:has(~ div ${above}) .overflow-y-auto`)
    .analyze();
  expect(violations).toEqual([]);
}

/** A state that was designed for both themes: looked at and kept in each. */
export async function bothThemes(page: Page, name: string) {
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await expectNoViolations(page);
    await picture(page, `${name}-${colorScheme}`);
  }
}

/** Where the app says what was done. */
export const toasts = (page: Page) =>
  page.getByRole("region", { name: /^(Сповіщення|Notifications)$/ });

/** What was done is told once, and never over a sheet or a question (#15). Ask at once: it goes. */
export async function expectTold(page: Page, text: string) {
  await expect(toasts(page)).toHaveText(text);
  expect(await page.locator('[role$="dialog"][data-open]').count()).toBe(0);
}
