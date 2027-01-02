import { expect, test, type Page } from "@playwright/test";
import {
  addWish,
  befriend,
  button,
  dialog,
  expectNoViolations,
  heading,
  newList,
  pickNames,
  picture,
  signUp,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const take = async (reader: Page, title: RegExp) => {
  await button(reader, title).click();
  await button(reader, "Подарую це").click();
  await expect(dialog(reader)).toContainText("Ти це даруєш.");
  await button(reader, "Закрити").click();
  await expect(dialog(reader)).toHaveCount(0);
};

test("a closed list takes the reserved gift away and leaves the title of the bought one (FR-005)", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");
  await newList(page, "Мої бажання");
  for (const title of ["Плед", "Книжка", "Гра"]) await addWish(page, title);

  await friend.goto("/people");
  await friend.getByRole("link", { name: /Оля/ }).click();
  await take(friend, /Плед/);
  await take(friend, /Книжка/);
  await friend.goto("/gifting");
  await button(friend, /Плед.*взято/).click();
  await button(friend, "Позначити купленим").click();
  await expect(button(friend, "Скасувати позначку «куплено»")).toBeVisible();

  // chosen by the name of their group, the reader keeps both and is told who else reads (US3.3)
  await button(page, "Бачать усі мої групи").click();
  await dialog(page)
    .getByRole("radio", { name: /Вибрані люди й групи/ })
    .check();
  await pickNames(page, "Хто саме", "🏡 Сім’я");
  await button(page, "Зберегти").click();
  await expect(button(page, "Бачать: група «Сім’я»")).toBeVisible();
  await friend.goto("/people");
  await friend.getByRole("link", { name: /Оля/ }).click();
  await expect(friend.getByText("Бачать: група «Сім’я».")).toBeVisible();
  await expect(button(friend, /Куплено тобою.*Плед/)).toBeVisible();
  await expect(button(friend, /Даруєш ти.*Книжка/)).toBeVisible();

  // the friend is just about to take the third one
  await button(friend, /Гра/).click();
  await expect(button(friend, "Подарую це")).toBeVisible();
  await button(page, "Бачать: група «Сім’я»").click();
  await dialog(page).getByRole("radio", { name: "Тільки я" }).check();
  await button(page, "Зберегти").click();
  await expect(button(page, "Бачу тільки я")).toBeVisible();
  await button(friend, "Подарую це").click();
  await expect(friend.getByText(/Можливо, список закрили/)).toBeVisible();

  await friend.goto("/gifting");
  const closed = button(friend, /Плед.*список для тебе закрито.*куплено/);
  await expect(closed).toBeVisible();
  await expect(button(friend, /Книжка|Гра/)).toHaveCount(0);
  await expect(friend.getByText(/Оля/)).toHaveCount(0);
  await closed.click();
  await expect(dialog(friend)).toContainText("тож лишилася тільки назва");
  await expect(button(friend, "Скасувати позначку «куплено»")).toHaveCount(0);
  await expectNoViolations(friend);
  await picture(friend, "gift-closed");
});

test("by link, only an account learns what is taken, and a name only who knows the giver (FR-004, US4.1)", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");
  await newList(page, "Мої бажання", "Усі, хто має посилання");
  await addWish(page, "Плед");
  await button(page, "Поділитися").click();
  const link = await page.getByLabel("Посилання", { exact: true }).inputValue();

  await friend.goto(link);
  await expect(heading(friend, "Мої бажання", 2)).toBeVisible();
  await button(friend, /Плед/).click();
  await dialog(friend)
    .getByRole("switch", { name: /Показати моє ім’я/ })
    .check();
  await button(friend, "Подарую це").click();
  await expect(dialog(friend)).toContainText("Ти це даруєш.");

  const stranger = await visitor(browser);
  await stranger.goto(link);
  await expect(button(stranger, /Плед/)).toBeVisible();
  await expect(stranger.getByText(/дарують/)).toHaveCount(0);
  await button(stranger, /Плед/).click();
  await expect(dialog(stranger)).toContainText("Увійди, і ми повернемо тебе до цього списку.");
  await expect(dialog(stranger)).not.toContainText("дарують");
  await button(stranger, "Закрити").click();
  await expect(dialog(stranger)).toHaveCount(0);
  await button(stranger, "Увійти").click();
  await signUp(stranger, "Перехожий");

  await expect(stranger.getByText("Ти тут за посиланням.")).toBeVisible();
  await expect(stranger.getByText("Бачить кожен, хто має посилання.")).toBeVisible();
  await expect(button(stranger, /Вже дарують.*Плед/)).toBeVisible();
  await expect(stranger.getByText(/Андрій/)).toHaveCount(0);
  await expectNoViolations(stranger);
  await picture(stranger, "claim-taken-by-link");
});
