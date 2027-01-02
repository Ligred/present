import { expect, test, type Page } from "@playwright/test";
import { codeField, emailCode, newEmail, register } from "./account.js";
import {
  addWish,
  button,
  chip,
  dialog,
  expectNoViolations,
  heading,
  newList,
  pickDay,
  picker,
  picture,
  pullDown,
  signUp,
} from "./people.js";

// so that a test, and not the service worker, answers instead of the API
test.use({
  locale: "uk-UA",
  storageState: { cookies: [], origins: [] },
  serviceWorkers: "block",
});
test.describe.configure({ timeout: 90_000 });

const sheet = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toISOString().slice(0, 10);
const cell = (page: Page, date: string) => page.locator(`[data-value="${date}"]`);
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

/** Forty people in the group, the first of them a guest, without signing anyone up. */
async function crowd(page: Page) {
  await page.route("**/api/people", async (route) => {
    const url = route
      .request()
      .url()
      .replace(/people$/, "groups");
    const answer = await route.fetch({ url });
    const own = (await answer.json()) as { id: string; name: string; emoji: string }[];
    const groups = own.map(({ id, name, emoji }) => ({ id, name, emoji }));
    const people = Array.from({ length: 40 }, (_, index) => ({
      userId: `00000000-0000-4000-8000-0000000000${index + 10}`,
      displayName: `Людина ${index + 1}`,
      avatarUrl: null,
      isGuest: index === 0,
      birthday: null,
      groups,
    }));
    await route.fulfill({ json: people });
  });
}

test("an event is planned with the calendar and a field of people, by touch and by keyboard (#18)", async ({
  page,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill("Родина");
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await expect(heading(page, "🏡 Родина")).toBeVisible();
  await crowd(page);
  await page.goto("/events/new");

  const when = picker(page, "Коли");
  const invited = picker(page, "Кого кличемо");
  await expect(invited).toContainText("Людина 1, Людина 2, Людина 3 та ще 37");
  // the whole form on two screens of a phone
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(2 * 844);

  // the form is not sent without a day, and leads to its field
  await page.getByLabel("Назва").fill("Новий рік");
  await button(page, "Створити подію").click();
  await expect(page.getByText("Обери день.")).toBeVisible();
  await expect(when).toBeFocused();
  await expect(when).toHaveAccessibleDescription("Обери день.");
  await expectNoViolations(page);
  await picture(page, "event-new-no-day");

  await page.keyboard.press("Enter");
  const calendar = sheet(page, "Коли");
  await expect(calendar.getByText("Минулі дні вибрати не можна.")).toBeVisible();
  await expect(button(page, "Попередній місяць")).toBeDisabled();
  await expectNoViolations(page);
  await picture(page, "calendar");
  const box = await cell(page, day(0)).boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  // the arrow keys go no further back than today, and on to the next month
  await cell(page, day(0)).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(cell(page, day(0))).toBeFocused();
  for (let week = 0; week < 5; week += 1) await page.keyboard.press("ArrowDown");
  await expect(cell(page, day(35))).toBeFocused();
  await page.keyboard.press("Enter");
  // it only selects, and what is selected stays however the sheet is left
  await expect(cell(page, day(35))).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(calendar).toHaveCount(0);
  await expect(when).toBeFocused();
  await expect(when).toContainText(String(Number(day(35).slice(8))));
  await expect(page.getByText("Обери день.")).toHaveCount(0);
  await expect(page.getByLabel("Назва")).toHaveValue("Новий рік");

  await invited.click();
  const people = sheet(page, "Кого кличемо");
  await expect(people.getByRole("checkbox").first()).toContainText(
    "Гість: тільки в межах «Родина»",
  );
  await expectNoViolations(page);
  await picture(page, "people-many");
  await people.getByLabel("Знайти").fill("людина 40");
  await expect(people.getByRole("checkbox")).toHaveCount(1);
  await people.getByRole("checkbox").uncheck();
  // nothing in it sends the form that it was opened from
  await people.getByRole("checkbox").press("Enter");
  await people.getByLabel("Знайти").press("Enter");
  await expect(people).toBeVisible();
  await people.getByLabel("Знайти").fill("нікого такого");
  await expect(people.getByText("Нічого не знайдено.")).toBeVisible();
  // beside the sheet
  await page.mouse.click(20, 15);
  await expect(people).toHaveCount(0);
  await expect(page).toHaveURL(/\/events\/new$/);
  await expect(invited).toContainText("та ще 36");
  await expect(page.getByLabel("Назва")).toHaveValue("Новий рік");

  for (const width of [360, 834, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await fits(page)).toBe(true);
    await picture(page, `event-new-${width}`);
    await when.click();
    await expect(cell(page, day(35))).toBeVisible();
    await picture(page, `calendar-${width}`);
    await button(page, "Готово").click();
    await expect(calendar).toHaveCount(0);
  }
});

test("a choice made in a sheet over a form is a change of that form (#18)", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/events/new");
  await page.getByRole("radio", { name: /^Свято/ }).check();
  await page.getByLabel("Назва").fill("Новосілля");
  await pickDay(page, day(30));
  await button(page, "Створити подію").click();
  await expect(heading(page, "Новосілля")).toBeVisible();

  const edit = sheet(page, "Змінити подію");
  const question = page.getByRole("alertdialog");
  await button(page, "Дії з подією").click();
  await button(page, "Змінити подію").click();
  await pickDay(page, day(40));
  await expect(edit).toBeVisible();
  await expect(question).toHaveCount(0);
  await expect(picker(page, "Коли")).toContainText(String(Number(day(40).slice(8))));
  await page.keyboard.press("Escape");
  await expect(question).toContainText("Відкинути написане?");
  await button(page, "Залишити").click();

  // the calendar is pulled down by itself, and the form under it stays
  await picker(page, "Коли").click();
  await pullDown(page, page.getByRole("heading", { name: "Коли", exact: true }));
  await expect(sheet(page, "Коли")).toHaveCount(0);
  await expect(edit).toBeVisible();
  await expect(question).toHaveCount(0);
  await button(page, "Зберегти").click();
  await expect(edit).toHaveCount(0);
});

test("how many, in which money and how much it is wanted, without a list or a number pad (#18)", async ({
  page,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await addWish(page, "Чашка", async (form) => {
    const quantity = form.getByRole("spinbutton", { name: "Кількість" });
    await expect(button(form, "Менше")).toBeDisabled();
    await button(form, "Більше").click();
    await expect(quantity).toHaveValue("2");
    await quantity.press("ArrowUp");
    await expect(quantity).toHaveValue("3");
    await quantity.fill("5000");
    await quantity.blur();
    await expect(quantity).toHaveValue("999");
    await expect(button(form, "Більше")).toBeDisabled();
    await quantity.fill("4");
    // left empty, it goes back to what it was
    await quantity.fill("");
    await quantity.blur();
    await expect(quantity).toHaveValue("4");

    await form.getByLabel("Ціна").fill("20");
    await chip(form, "₴ UAH").focus();
    await form.keyboard.press("ArrowRight");
    await expect(chip(form, "$ USD")).toBeChecked();
    await chip(form, "Дуже").check();
    await expectNoViolations(form);
    await picture(form, "wish-form");
  });
  await button(page, /Чашка/).click();
  await expect(dialog(page)).toContainText("4 штуки");
  await expect(dialog(page)).toContainText("Дуже хочеться");
  await expect(dialog(page)).toContainText("$");
});

test("the emailed code is pasted into its six boxes, and sent only when whole (#18)", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "a-password-123", "Оля");
  const send = button(page, "Підтвердити");
  await expect(codeField(page)).toHaveAttribute("autocomplete", "one-time-code");
  await codeField(page).fill("12345");
  await expect(send).toBeDisabled();
  await expectNoViolations(page);
  await picture(page, "code");

  const code = await emailCode(email);
  await page.evaluate(
    (text) => navigator.clipboard.writeText(text),
    `${code.slice(0, 3)}-${code.slice(3)}`,
  );
  await codeField(page).fill("");
  await page.keyboard.press("ControlOrMeta+V");
  await expect(codeField(page)).toHaveValue(code);
  await send.click();
  await expect(codeField(page)).toHaveCount(0);
});
