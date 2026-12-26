import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  addWish,
  befriend,
  button,
  dialog,
  expectNoViolations,
  heading,
  newList,
  picture,
  signUp,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

const openList = async (reader: Page) => {
  await reader.goto("/people");
  await reader.getByRole("link", { name: /Оля/ }).click();
  await expect(heading(reader, "Список: Оля")).toBeVisible();
};

/** An owner with a list, and two friends from the same group who can read it. */
async function party(owner: Page, browser: Browser) {
  await owner.goto("/");
  await signUp(owner, "Оля");
  const [first, second] = [await visitor(browser), await visitor(browser)];
  await befriend(owner, first, "Андрій");
  await owner.goto("/people");
  await owner.getByRole("link", { name: /Сім’я Учасників/ }).click();
  await button(owner, "Запросити").click();
  await button(owner, "Створити посилання").click();
  await second.goto(await owner.getByLabel("Посилання").inputValue());
  await button(second, "Увійти або зареєструватися").click();
  await signUp(second, "Ірина");
  await button(second, "Приєднатися").click();
  await expect(heading(second, "🏠 Сім’я")).toBeVisible();
  await newList(owner, "Мої бажання");
  return { first, second };
}

test("a gift is taken, bought and let go, and the owner sees nothing", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Плед");
  await addWish(page, "Книжка");
  const before = await page.getByRole("main").ariaSnapshot();

  await first.goto("/gifting");
  await expect(heading(first, "Поки нічого не взято", 2)).toBeVisible();
  await picture(first, "gifts-empty");
  await openList(first);
  await expect(first.getByText("Оля не дізнається, хто що взяв.")).toBeVisible();
  await button(first, /Плед/).click();
  await expectNoViolations(first);
  await picture(first, "claim-free");
  await dialog(first)
    .getByRole("checkbox", { name: /Показати моє ім’я/ })
    .check();
  await button(first, "Подарую це").click();
  await expect(dialog(first)).toContainText("Ти це даруєш. Оля не бачить.");
  await expectNoViolations(first);
  await picture(first, "claim-mine");
  await button(first, "Закрити").click();
  await expect(button(first, /Даруєш ти.*Плед/)).toBeVisible();

  await openList(second);
  await expect(button(second, /Вже дарують: Андрій.*Плед/)).toBeVisible();
  await button(second, "Вільні").click();
  await expect(button(second, /Плед/)).toHaveCount(0);
  await expect(button(second, /Книжка/)).toBeVisible();
  await button(second, "Усе").click();
  await expectNoViolations(second);
  await picture(second, "claim-taken-list");
  await button(second, /Плед/).click();
  await expect(button(second, "Подарую це")).toHaveCount(0);

  await page.reload();
  await expect(button(page, /Плед/)).toBeVisible();
  await expect.poll(() => page.getByRole("main").ariaSnapshot()).toBe(before);

  await first.goto("/gifting");
  await button(first, /Плед.*Отримувач: Оля.*взято/).click();
  await button(first, "Позначити купленим").click();
  await expect(button(first, "Скасувати позначку «куплено»")).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "gift-bought");
  await button(first, "Не буду дарувати").click();
  await first.getByRole("alertdialog").getByRole("button", { name: "Звільнити" }).click();
  await expect(heading(first, "Поки нічого не взято", 2)).toBeVisible();
  await second.reload();
  await expect(button(second, /дарують.*Плед/)).toHaveCount(0);
});

test("whoever is second is told so", async ({ page, browser }) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Плед");
  for (const reader of [first, second]) {
    await openList(reader);
    await button(reader, /Плед/).click();
  }

  await button(first, "Подарую це").click();
  await expect(dialog(first)).toContainText("Ти це даруєш.");
  await button(second, "Подарую це").click();

  await expect(second.getByRole("alert")).toHaveText(
    "Щойно це взяв хтось інший. Обери інший подарунок.",
  );
  await expect(dialog(second)).toContainText("Вже дарують");
  await expect(button(second, "Подарую це")).toHaveCount(0);
  await expectNoViolations(second);
  await picture(second, "claim-too-late");
});

test("several pieces are shared, and the giver learns what became of them", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Чашка", async (form) => {
    await form.getByLabel("Кількість").fill("3");
  });
  await openList(first);
  await button(first, /Чашка/).click();
  await openList(second);
  await button(second, /Чашка/).click();
  await second.getByLabel("Скільки візьму").fill("2");
  await first.getByLabel("Скільки візьму").fill("2");
  await dialog(first)
    .getByRole("checkbox", { name: /Показати моє ім’я/ })
    .check();
  await button(first, "Подарую це").click();
  await expect(dialog(first)).toContainText("Ти це даруєш.");
  // two were typed when only one is left: the refusal leads on, not to a dead end
  await button(second, "Подарую це").click();
  await expect(second.getByRole("alert").filter({ hasText: "Стільки вже немає" })).toBeVisible();
  await expect(dialog(second)).toContainText("Лишилося: 1 з 3");
  await button(second, "Подарую це").click();
  await expect(dialog(second)).toContainText("Ти це даруєш.");
  await button(second, "Не буду дарувати").click();
  await second.getByRole("alertdialog").getByRole("button", { name: "Звільнити" }).click();
  await expect(button(second, "Подарую це")).toBeVisible();
  await button(second, "Закрити").click();
  await expect(button(second, /Лишилося: 1 з 3.*Чашка/)).toBeVisible();
  await button(second, /Чашка/).click();
  await expect(dialog(second)).toContainText("Вже дарують: Андрій");
  await button(second, "Закрити").click();

  await button(page, /Чашка/).click();
  await button(page, "Редагувати").click();
  await page.getByLabel("Кількість").fill("1");
  await button(page, "Зберегти").click();
  await expect(dialog(page)).toHaveCount(0);
  await first.goto("/gifting");
  await expect(first.getByText(/Оля тепер хоче 1 шт\., а взято більше/)).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "gifts-overbooked");

  await button(page, /Чашка/).click();
  await button(page, "Видалити").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
  // the friend had it open when it went
  await button(second, /Чашка/).click();
  await button(second, "Подарую це").click();
  await expect(second.getByText("Цього бажання більше немає в списку.")).toBeVisible();
  await first.reload();
  await button(first, /Чашка.*більше не в списку/).click();
  await expectNoViolations(first);
  await picture(first, "gift-removed");
  await button(first, "Прибрати звідси").click();
  await first.getByRole("alertdialog").getByRole("button", { name: "Прибрати звідси" }).click();
  await expect(heading(first, "Поки нічого не взято", 2)).toBeVisible();
});
