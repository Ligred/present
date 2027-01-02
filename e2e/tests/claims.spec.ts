import { expect, test } from "@playwright/test";
import {
  addWish,
  button,
  chip,
  closeSheet,
  dialog,
  expectNoViolations,
  expectTold,
  heading,
  openList,
  party,
  picture,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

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
    .getByRole("switch", { name: /Показати моє ім’я/ })
    .check();
  await button(first, "Подарую це").click();
  await expect(dialog(first)).toContainText("Ти це даруєш. Оля не бачить.");
  await expect(dialog(first)).toContainText("Записано. Це лишиться сюрпризом");
  await expect(first.locator("[data-confetti]")).toBeHidden();
  await expectNoViolations(first);
  await picture(first, "claim-mine");
  await closeSheet(first);
  await expect(button(first, /Даруєш ти.*Плед/)).toBeVisible();

  await openList(second);
  await expect(button(second, /Дарує Андрій.*Плед/)).toBeVisible();
  await chip(second, "Вільні").click();
  await expect(button(second, /Плед/)).toHaveCount(0);
  await expect(button(second, /Книжка/)).toBeVisible();
  await chip(second, "Усе").click();
  await expectNoViolations(second);
  await picture(second, "claim-taken-list");
  await button(second, /Плед/).click();
  await expect(button(second, "Подарую це")).toHaveCount(0);

  await page.reload();
  await expect(button(page, /Плед/)).toBeVisible();
  await expect.poll(() => page.getByRole("main").ariaSnapshot()).toBe(before);

  await first.goto("/gifting");
  await button(first, /Плед.*Отримувач: Оля.*взято/).click();
  await expect(dialog(first)).toContainText("Отримувач: Оля");
  await expectNoViolations(first);
  await picture(first, "gift-reserved");
  await button(first, "Куплено").click();
  await expect(button(first, "Скасувати позначку «куплено»")).toBeVisible();
  await expect(dialog(first)).toContainText("Позначено купленим");
  await expectNoViolations(first);
  await picture(first, "gift-bought");
  await button(first, "Не буду дарувати").click();
  await first.getByRole("alertdialog").getByRole("button", { name: "Звільнити" }).click();
  await expectTold(first, "Подарунок знову вільний");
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
  await expect(button(second, "Подарую це")).toHaveCount(0);
  await expectNoViolations(second);
  await picture(second, "claim-too-late");
  await button(second, "Повернутись до списку").click();
  await expect(dialog(second)).toHaveCount(0);
  await button(second, /Вже дарують.*Плед/).click();
  await expect(dialog(second)).toContainText("Вже хтось дарує");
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
  await second.getByLabel("Візьму з 3 штук").fill("2");
  await first.getByLabel("Візьму з 3 штук").fill("2");
  await dialog(first)
    .getByRole("switch", { name: /Показати моє ім’я/ })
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
  await expectTold(second, "Подарунок знову вільний");
  await expect(button(second, /Лишилося: 1 з 3.*Чашка/)).toBeVisible();
  await button(second, /Чашка/).click();
  await expect(dialog(second)).toContainText("Дарує Андрій");
  await closeSheet(second);

  await button(page, /Чашка/).click();
  await button(page, "Редагувати").click();
  await page.getByLabel("Кількість").fill("1");
  await button(page, "Зберегти").click();
  await expect(dialog(page)).toHaveCount(0);
  await first.goto("/gifting");
  await expect(first.getByText(/Оля тепер хоче 1 штуку, а взято більше/)).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "gifts-overbooked");

  await button(page, /Чашка/).click();
  await button(page, "Видалити").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
  // the friend had it open when it went
  await button(second, /Чашка/).click();
  await button(second, "Подарую це").click();
  await expect(second.getByText("Це бажання тобі вже недоступне.")).toBeVisible();
  await first.reload();
  await button(first, /Чашка.*більше не в списку/).click();
  await expectNoViolations(first);
  await picture(first, "gift-removed");
  await button(first, "Прибрати звідси").click();
  await first.getByRole("alertdialog").getByRole("button", { name: "Прибрати звідси" }).click();
  await expectTold(first, "Прибрано");
  await expect(heading(first, "Поки нічого не взято", 2)).toBeVisible();
});
