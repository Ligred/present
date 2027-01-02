import { expect, test, type Page } from "@playwright/test";
import {
  button,
  dialog,
  expectNoViolations,
  heading,
  newList,
  picture,
  signUp,
  visitor,
} from "./people.js";

// US7.2 and US8.4 where link-preview.spec does not look: a shop that is slow, a link that is
// changed meanwhile, and a guest. The API is stood in for, so nothing leaves this machine.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

const link = (page: Page) => page.getByLabel("Посилання на товар");
const cup = { title: "Чашка з магазину", imageUrl: null, price: null };

test("a slow shop keeps nobody from saving, and its late answer changes nothing", async ({
  page,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  const waiting: (() => void)[] = [];
  await page.route("**/api/link-preview", async (route) => {
    await new Promise<void>((resolve) => waiting.push(resolve));
    await route.fulfill({ json: cup });
  });

  await button(page, "Додати бажання").click();
  await page.getByLabel("Посилання з магазину").fill("https://shop.example.test/cup");
  await button(page, "Заповнити з посилання").click();
  await expect(page.getByText("Читаємо сторінку магазину…")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "item-link-reading");
  // by hand is one press away, and the name takes the keyboard
  await button(page, "Додати вручну").click();
  await expect(page.getByLabel("Назва")).toBeFocused();
  await expect(link(page)).toHaveValue("https://shop.example.test/cup");
  await expect(page.getByText("Читаємо сторінку магазину…")).toBeVisible();
  // another link was typed while the first one was read
  await link(page).fill("https://shop.example.test/book");
  await expect.poll(() => waiting.length).toBe(1);
  waiting[0]?.();
  await expect(page.getByText("Читаємо сторінку магазину…")).toHaveCount(0);
  await expect(page.getByLabel("Назва")).toHaveValue("");

  await button(page, "Заповнити з посилання").click();
  await expect.poll(() => waiting.length).toBe(2);
  await page.getByLabel("Назва").fill("Книга");
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
  waiting[1]?.();
  await expect(button(page, /^Книга/)).toBeVisible();
  await expect(page.getByText("Чашка з магазину")).toHaveCount(0);
});

test("a guest is told that links are read only with an account, and saves by hand", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill("Сім’я");
  await page.getByRole("radio", { name: "Дім" }).check();
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const guest = await visitor(browser);
  await guest.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  await button(guest, "Зайти як гість").click();
  await guest.getByLabel("Ім’я").fill("Дід Василь");
  await button(guest, "Приєднатися").click();
  await expect(heading(guest, "🏡 Сім’я")).toBeVisible();

  // the first list comes with the first wish
  await guest.goto("/lists");
  await button(guest, "Додати бажання").click();
  await link(guest).fill("https://shop.example.test/cup");
  await expect(guest.getByText("Заповнення з посилання є тільки з акаунтом.")).toBeVisible();
  await expect(button(guest, "Заповнити з посилання")).toHaveCount(0);
  await guest.getByLabel("Назва").fill("Чашка");
  await expectNoViolations(guest);
  await picture(guest, "new-wish-guest");
  // the way to an account asks before it loses what was typed
  await guest.getByRole("link", { name: "Створити", exact: true }).click();
  await guest.getByRole("alertdialog").getByRole("button", { name: "Залишити" }).click();
  await expect(guest.getByLabel("Назва")).toHaveValue("Чашка");
  await button(guest, "Додати в список").click();
  await expect(dialog(guest)).toHaveCount(0);
  await expect(button(guest, /^Чашка/)).toBeVisible();
});
