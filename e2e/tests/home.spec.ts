import { expect, test, type Page } from "@playwright/test";
import {
  addWish,
  bothThemes,
  button,
  closeSheet,
  dialog,
  expectNoViolations,
  expectTold,
  heading,
  newList,
  party,
  picture,
  signUp,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
// several people sign up in each of these journeys
test.describe.configure({ timeout: 90_000 });

const part = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** A birthday so many days from now. */
async function setBirthday(page: Page, fromNow: number) {
  const date = new Date();
  date.setDate(date.getDate() + fromNow);
  await page.goto("/profile");
  const form = page.getByRole("group", { name: "День народження" });
  await form.getByLabel("День", { exact: true }).selectOption(String(date.getDate()));
  await form.getByLabel("Місяць").selectOption(String(date.getMonth() + 1));
  await button(page, "Зберегти").first().click();
  await expectTold(page, "Збережено");
}

test("home leads to the nearest birthday, the gifts, the groups and the people", async ({
  page: owner,
  browser,
}) => {
  const { first, second } = await party(owner, browser);
  await addWish(owner, "Чашка");
  await addWish(owner, "Книга");
  await setBirthday(owner, 12);
  await setBirthday(second, 40);

  await first.goto("/");
  await expect(heading(first, "Скоро свята")).toBeVisible();
  const hero = first.getByRole("link", { name: /Оля.*День народження/ });
  await expect(hero).toContainText("через 12 днів");
  await expect(hero).toContainText("2 бажання, 2 вільні");
  // each person once: Оля leads, so she is not among the others
  await expect(part(first, "Близькі").getByRole("listitem")).toHaveText([/Ірина/]);
  await expect(part(first, "Ти даруєш")).toHaveCount(0);
  await expectNoViolations(first);
  await picture(first, "home");

  await hero.click();
  await expect(heading(first, "Список: Оля")).toBeVisible();
  await button(first, /^Чашка/).click();
  await button(first, "Подарую це").click();
  await expect(dialog(first).getByText("Ти це даруєш.", { exact: false })).toBeVisible();

  await first.goto("/");
  await expect(hero).toContainText("1 вільне");
  const giving = part(first, "Ти даруєш");
  const card = giving.getByRole("button", { name: /^Чашка, Оля, Ще не куплено, до \d+ \S+$/ });
  await expect(card).toBeVisible();
  // the same day in its row among the gifts and in its sheet, red in the last week
  const byDay = /Отримувач: Оля, до \d+ \S+/;
  await first.goto("/gifting");
  const gift = first.getByRole("main").getByRole("listitem").getByRole("button");
  await expect(gift).toHaveAccessibleName(byDay);
  await setBirthday(owner, 6);
  await first.reload();
  await expect(gift).toHaveAccessibleName(byDay);
  await bothThemes(first, "gifts-by-day");
  await first.goto("/");
  await card.click();
  await expect(dialog(first)).toContainText(byDay);
  await button(first, "Куплено").click();
  await expect(dialog(first).getByText("Куплено. Оля не бачить.")).toBeVisible();
  await expectNoViolations(first);
  await closeSheet(first);
  await expect(giving.getByRole("button", { name: "Чашка, Оля, Куплено" })).toBeVisible();
  await picture(first, "home-giving");

  await part(first, "Групи").getByRole("link", { name: /Сім’я/ }).click();
  await expect(heading(first, "🏡 Сім’я")).toBeVisible();

  // the person it is for learns nothing from her own home
  await owner.goto("/");
  await expect(part(owner, "Близькі")).toBeVisible();
  await expect(part(owner, "Ти даруєш")).toHaveCount(0);
  await expect(owner.getByRole("main")).not.toContainText("1 вільне");
  await expect(owner.getByRole("main")).not.toContainText("Чашка");
});

test("home in no group says how to start", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Тарас");
  await expect(heading(page, "Привіт, Тарас")).toBeVisible();
  await expect(heading(page, "Почни зі своїх", 2)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "home-empty");
  await button(page, "Створити групу").click();
  await page.getByLabel("Назва").fill("Сім’я");
  await page.getByRole("radio", { name: "Дім" }).check();
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await expect(heading(page, "🏡 Сім’я")).toBeVisible();

  // still alone, so the next step is here too
  await page.goto("/");
  await button(page, "Запросити").click();
  await expect(button(page, "Створити посилання")).toBeVisible();
});

test("a guest’s home has their group and no way to make another", async ({ page, browser }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await page.goto("/people");
  await button(page, "Нова група").click();
  await page.getByLabel("Назва").fill("Сім’я");
  await page.getByRole("radio", { name: "Дім" }).check();
  await dialog(page).getByRole("button", { name: "Створити групу" }).click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  const guest = await visitor(browser);
  await guest.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  await button(guest, "Продовжити як гість").click();
  await guest.getByLabel("Ім’я").fill("Дід Василь");
  await button(guest, "Приєднатися").click();
  await expect(heading(guest, "🏡 Сім’я")).toBeVisible();

  await guest.goto("/");
  await expect(heading(guest, "Привіт, Дід Василь")).toBeVisible();
  await expect(guest.getByText("Доступ є лише в цьому браузері.")).toBeVisible();
  await expect(part(guest, "Групи").getByRole("link", { name: /Сім’я/ })).toBeVisible();
  await expect(part(guest, "Близькі").getByRole("link", { name: /Оля/ })).toBeVisible();
  await expect(button(guest, "Створити групу")).toHaveCount(0);
  await expectNoViolations(guest);
  await picture(guest, "home-guest");
});
