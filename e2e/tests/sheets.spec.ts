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
  pullDown,
  signUp,
  toasts,
  wishByHand,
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
const link = (page: Page) => page.getByLabel("Посилання з магазину");
/** The strip of the page that a sheet leaves free above itself. */
const tapBeside = (page: Page) => page.mouse.click(20, 15);

interface Watcher extends EventTarget {
  destroy(): void;
}

/** Android's Back, as the browser tells the newest layer of it. */
const pressBack = (page: Page) =>
  page.evaluate(() => {
    const { watchers } = window as unknown as { watchers: EventTarget[] };
    watchers.at(-1)?.dispatchEvent(new Event("cancel", { cancelable: true }));
  });

/** Keeps what listens to Back where `pressBack` finds it: no browser here has the button. */
const watchBack = (page: Page) =>
  page.addInitScript(() => {
    const scope = window as unknown as {
      watchers: EventTarget[];
      CloseWatcher: new () => Watcher;
    };
    scope.watchers = [];
    scope.CloseWatcher = class extends scope.CloseWatcher {
      constructor() {
        super();
        scope.watchers.push(this);
      }
      override destroy() {
        scope.watchers = scope.watchers.filter((each) => each !== this);
        super.destroy();
      }
    };
  });

test("an untouched sheet closes at once, and what was typed is not lost without a question", async ({
  page,
}) => {
  await watchBack(page);
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  const add = button(page, "Додати бажання");

  // every way out of an untouched one gives the keyboard back to the button that opened it
  const ways = {
    "a tap beside": () => tapBeside(page),
    Escape: () => page.keyboard.press("Escape"),
    "the X": () => button(page, "Закрити").click(),
    Back: () => pressBack(page),
    "a pull at the title": () =>
      pullDown(page, dialog(page).getByRole("heading", { level: 2 }).first()),
    "a pull at the grip": () => pullDown(page, dialog(page).locator(":scope > span[aria-hidden]")),
  };
  for (const [way, leave] of Object.entries(ways)) {
    await test.step(`untouched: ${way}`, async () => {
      await add.click();
      await expect(link(page)).toBeInViewport();
      await leave();
      await expect(dialog(page), way).toHaveCount(0);
      await expect(question(page)).toHaveCount(0);
      await expect(add).toBeFocused();
    });
  }

  await wishByHand(page);
  await title(page).fill("Синя чашка");
  // a swipe inside the form is no way out
  await pullDown(page, page.getByText("Наскільки хочеться"));
  await expect(question(page)).toHaveCount(0);
  for (const [way, leave] of Object.entries(ways)) {
    await test.step(`typed in: ${way}`, async () => {
      await leave();
      await expect(question(page), way).toContainText("Відкинути написане?");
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
  await expect(link(page)).toHaveValue("");
  await closeSheet(page);

  // the name of a new list is typed one step before
  await page.goto("/lists");
  await button(page, "Новий список").click();
  await title(page).fill("Для дому");
  await button(page, "Далі: хто бачить").click();
  await expect(dialog(page).getByRole("radio", { name: "Тільки я" })).toBeVisible();
  await page.keyboard.press("Escape");
  await answer(page, "Залишити");
  await expect(dialog(page).getByRole("button", { name: "Створити список" })).toBeVisible();
});

test.describe("on a small phone", () => {
  test.use({ viewport: { width: 360, height: 640 }, colorScheme: "dark" });

  test("the main button stays in sight over the keyboard, and a sheet is lighter than the page", async ({
    page,
  }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await newList(page, "Мої бажання");
    await wishByHand(page);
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
