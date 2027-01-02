import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  addWish,
  button,
  closeSheet,
  dialog,
  expectNoViolations,
  expectTold,
  newList,
  picture,
  signUp,
  toasts,
} from "./people.js";

// with the motion, because a sheet is dragged, and is closed while it still comes in
test.use({
  locale: "uk-UA",
  storageState: { cookies: [], origins: [] },
  contextOptions: { reducedMotion: "no-preference" },
});
test.describe.configure({ timeout: 90_000 });

const question = (page: Page) => page.getByRole("alertdialog");
const answer = (page: Page, name: string) =>
  question(page).getByRole("button", { name, exact: true }).click();
const title = (page: Page) => page.getByLabel("Назва");
/** The strip of the page that a sheet leaves free above itself. */
const tapBeside = (page: Page) => page.mouse.click(20, 15);

/** Presses on something, pulls it far down and lets go. */
async function pullDown(page: Page, what: Locator) {
  // once it has stopped moving
  await what.click({ trial: true });
  const box = await what.boundingBox();
  if (!box) throw new Error("nothing to pull");
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, Math.min(y + 600, 830), { steps: 12 });
  await page.mouse.up();
}

test("an untouched sheet closes at once, and what was typed is not lost without a question", async ({
  page,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  const add = button(page, "Додати бажання");

  // every way out of an untouched one gives the keyboard back to the button that opened it
  const ways = [
    () => tapBeside(page),
    () => page.keyboard.press("Escape"),
    () => button(page, "Закрити").click(),
    () => pullDown(page, page.getByRole("heading", { name: "Нове бажання" })),
  ];
  for (const leave of ways) {
    await add.click();
    await expect(title(page)).toBeInViewport();
    await leave();
    await expect(dialog(page)).toHaveCount(0);
    await expect(question(page)).toHaveCount(0);
    await expect(add).toBeFocused();
  }

  await add.click();
  await title(page).fill("Синя чашка");
  // a swipe inside the form is no way out
  await pullDown(page, page.getByText("Наскільки хочеться"));
  await expect(question(page)).toHaveCount(0);
  for (const [index, leave] of ways.entries()) {
    await test.step(`way ${index + 1}: beside, Escape, the X, a pull`, async () => {
      await leave();
      await expect(question(page), `way ${index + 1}`).toContainText("Відкинути написане?");
      await answer(page, "Залишити");
      await expect(question(page)).toHaveCount(0);
      await expect(title(page)).toHaveValue("Синя чашка");
    });
  }
  await tapBeside(page);
  await expect(question(page)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "sheet-discard");
  await answer(page, "Відкинути");
  await expect(dialog(page)).toHaveCount(0);
  await add.click();
  await expect(title(page)).toHaveValue("");
  await closeSheet(page);

  // the name of a new list is typed one step before
  await page.goto("/lists");
  await button(page, "Новий список").click();
  await title(page).fill("Для дому");
  await button(page, "Далі: хто бачить").click();
  await expect(dialog(page).getByRole("radio", { name: "Тільки я" })).toBeVisible();
  await page.keyboard.press("Escape");
  await answer(page, "Залишити");
  await expect(button(page, "Створити список")).toBeVisible();
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 360, height: 640 }, colorScheme: "dark" });

  test("the main button stays in sight over the keyboard, and a sheet is lighter than the page", async ({
    page,
  }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await newList(page, "Мої бажання");
    await button(page, "Додати бажання").click();
    await title(page).fill("Плед");
    // what a keyboard leaves of the screen
    await page.setViewportSize({ width: 360, height: 360 });
    await expect(button(page, "Додати в список")).toBeInViewport({ ratio: 1 });
    await picture(page, "sheet-keyboard");
    await page.setViewportSize({ width: 360, height: 640 });
    await expectNoViolations(page);
    await picture(page, "sheet-dark");
    const ground = (what: Locator) => what.evaluate((box) => getComputedStyle(box).backgroundColor);
    expect(await ground(dialog(page))).not.toBe(await ground(page.locator("body")));
    await button(page, "Додати в список").click();
    await expect(dialog(page)).toHaveCount(0);

    await button(page, "Дії зі списком").click();
    await expect(button(page, "Видалити список")).toBeVisible();
    await expectNoViolations(page);
    await picture(page, "list-menu-dark");
    await button(page, "Видалити список").click();
    await expect(question(page)).toContainText("усі бажання в ньому зникнуть");
    await expectNoViolations(page);
    await picture(page, "list-delete-dark");
  });
});

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("actions are a menu for the arrow keys over a page that stays bright", async ({ page }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await newList(page, "Мої бажання");
    await addWish(page, "Плед");

    // in the corner, and it stays there under the pointer
    await expectTold(page, "Додано в список");
    expect(await toasts(page).boundingBox()).toEqual({ x: 876, y: 724, width: 380, height: 52 });
    await toasts(page).hover();
    await picture(page, "toast-wide");
    await page.waitForTimeout(3000);
    await expect(toasts(page)).toBeVisible();
    await page.mouse.move(640, 20);
    await expect(toasts(page)).toHaveCount(0);

    const more = button(page, "Дії зі списком");
    const item = (name: string) => page.getByRole("menuitem", { name });
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(item("Назва й опис")).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(item("Хто бачить")).toBeFocused();
    await page.keyboard.press("End");
    await expect(item("Видалити список")).toBeFocused();
    await expect(page.locator("[data-slot$=backdrop]")).toHaveCount(0);
    await expectNoViolations(page);
    await picture(page, "list-menu-wide");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(more).toBeFocused();

    // a question, and then a form, come in place of the menu and lead back to its button
    await more.click();
    await item("Видалити список").click();
    await expect(question(page)).toContainText("Видалити список?");
    await picture(page, "list-delete-wide");
    await answer(page, "Залишити");
    await expect(question(page)).toHaveCount(0);
    await expect(more).toBeFocused();
    await more.click();
    await item("Назва й опис").click();
    await expect(page.getByLabel("Опис", { exact: true })).toBeVisible();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expectNoViolations(page);
    await picture(page, "list-texts-wide");
    await closeSheet(page);
    await expect(more).toBeFocused();

    await button(page, /Плед/).click();
    await expect(button(page, "Редагувати")).toBeVisible();
    await expectNoViolations(page);
    await picture(page, "own-wish-wide");
  });
});
