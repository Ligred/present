import { expect, test } from "@playwright/test";
import { confirm, emailCode, newEmail, register } from "./account.js";
import {
  addWish,
  befriend,
  bothThemes,
  button,
  dialog,
  expectNoViolations,
  expectTold,
  heading,
  newList,
  pickNames,
  picture,
  signUp,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

test("the first wish makes the first list", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await page.goto("/lists");
  await expect(heading(page, "Ще немає списків", 2)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "lists-empty");

  await page.goto("/new");
  await button(page, /^Бажання/).click();
  await expect(dialog(page)).toContainText("Його бачитимуть твої групи, коли вони з’являться.");
  await page.getByLabel("Назва").fill("Навушники");
  await page.getByLabel("Ціна").fill("12,999");
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toContainText("Напиши ціну числом");
  await page.getByLabel("Ціна").fill("12 999");
  await expectNoViolations(page);
  await picture(page, "new-wish");
  await button(page, "Додати в список").click();
  await expectTold(page, "Додано в список");
  await picture(page, "toast");

  await expect(heading(page, "Мої бажання")).toBeVisible();
  await expect(button(page, /Навушники.*12\s999\s₴/)).toBeVisible();
  // there is no group yet, so nobody else sees it
  await expect(button(page, "Зараз не бачить ніхто інший")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "own-list");
  await page.goto("/lists");
  await expect(page.getByRole("link", { name: /Мої бажання/ })).toBeVisible();
  await picture(page, "lists");
});

test("a list is filled, changed and deleted", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Для дому", "Тільки я");
  await addWish(page, "Плед");
  await addWish(page, "Чашка", async (form) => {
    await form.getByLabel("Посилання на товар").fill("shop.example.test/cup");
    await form.getByLabel("Примітка").fill("синя");
    await form.getByRole("radio", { name: "Дуже" }).check();
  });

  await button(page, /Чашка/).click();
  await expect(dialog(page)).toContainText("синя");
  await expect(
    page.getByRole("link", { name: "Відкрити в магазині: shop.example.test" }),
  ).toHaveAttribute("href", "https://shop.example.test/cup");
  await expectNoViolations(page);
  await picture(page, "own-wish");
  await button(page, "Перенести вгору").click();
  await expect(page.getByRole("listitem").filter({ hasText: /Плед|Чашка/ })).toContainText([
    "Чашка",
    "Плед",
  ]);

  await button(page, /Чашка/).click();
  await button(page, "Редагувати").click();
  await expect(page.getByLabel("Примітка")).toHaveValue("синя");
  await page.getByLabel("Назва").fill("Велика чашка");
  await button(page, "Зберегти").click();
  await expectTold(page, "Збережено");
  await button(page, /Велика чашка/).click();
  await button(page, "Видалити").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
  await expectTold(page, "Видалено");
  await expect(button(page, /Велика чашка/)).toHaveCount(0);

  await button(page, "Дії зі списком").click();
  await button(page, "Видалити список").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити список" }).click();
  await expectTold(page, "Видалено");
  await expect(heading(page, "Ще немає списків", 2)).toBeVisible();
});

test("a wish moves to another list, and its form says who sees it there", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Для дому", "Тільки я");
  await newList(page, "За посиланням", "Усі, хто має посилання");
  await addWish(page, "Плед");

  await button(page, /Плед/).click();
  await button(page, "Редагувати").click();
  // the wish's own sheet makes room for the form
  await expect(dialog(page)).toHaveCount(1);
  await expect(dialog(page)).toContainText("Бачить кожен, хто має посилання");
  await dialog(page).getByRole("combobox", { name: "Список" }).selectOption("Для дому");
  await expect(dialog(page)).toContainText("Бачу тільки я");
  await button(page, "Зберегти").click();
  await expect(heading(page, "Для дому")).toBeVisible();
  await expect(button(page, /Плед/)).toBeVisible();

  await page.goto("/lists");
  await page.getByRole("link", { name: /За посиланням/ }).click();
  await button(page, "Бачить кожен, хто має посилання").click();
  await dialog(page).getByRole("radio", { name: "Тільки я" }).check();
  await expect(dialog(page)).toContainText("Посилання перестане працювати.");
});

test("a friend sees a list until the owner narrows it", async ({ page, browser }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");
  await newList(page, "Мої бажання");
  await addWish(page, "Плед");
  await newList(page, "Секретне", "Тільки я");

  await friend.goto("/people");
  await friend.getByRole("link", { name: /Оля/ }).click();
  await expect(heading(friend, "Список: Оля")).toBeVisible();
  await expect(heading(friend, "Мої бажання", 2)).toBeVisible();
  await expect(friend.getByText("Секретне")).toHaveCount(0);
  await picture(friend, "friend-list");
  await button(friend, /Плед/).click();
  await picture(friend, "friend-wish");
  await expect(button(friend, "Редагувати")).toHaveCount(0);
  await expectNoViolations(friend);

  await page.goto("/lists");
  await page.getByRole("link", { name: /Мої бажання/ }).click();
  await button(page, "Бачать усі мої групи").click();
  await page.getByRole("radio", { name: /Вибрані люди й групи/ }).check();
  await expect(button(page, "Зберегти")).toBeDisabled();
  await pickNames(page, "Хто саме", "Андрій");
  await expectNoViolations(page);
  await picture(page, "audience");
  await button(page, "Зберегти").click();
  await expect(button(page, "Бачать: Андрій")).toBeVisible();
  await friend.reload();
  await expect(heading(friend, "Мої бажання", 2)).toBeVisible();

  await button(page, "Бачать: Андрій").click();
  await page.getByRole("radio", { name: "Тільки я" }).check();
  await button(page, "Зберегти").click();
  await expect(button(page, "Бачу тільки я")).toBeVisible();
  await friend.reload();
  await expect(friend.getByText(/Можливо, список закрили/)).toBeVisible();
  await friend.goto("/people");
  await friend.getByRole("link", { name: /Оля/ }).click();
  await expect(heading(friend, "Відкритих списків немає", 2)).toBeVisible();
});

test("a share link is read signed out, survives sign-in and dies on reset", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await addWish(page, "Плед");
  await button(page, "Поділитися").click();
  await expect(dialog(page)).toContainText("навіть без входу");
  await button(page, "Зробити доступним").click();
  const link = await page.getByLabel("Посилання", { exact: true }).inputValue();
  expect(link).toMatch(/\/shared#[\w-]{43}$/);
  await expectNoViolations(page);
  await picture(page, "share-link");

  const reader = await visitor(browser);
  await reader.goto(link);
  await expect(heading(reader, "Список: Оля")).toBeVisible();
  await expect(button(reader, /Плед/)).toBeVisible();
  await expectNoViolations(reader);
  await picture(reader, "shared-signed-out");
  // from a wish there is one step less to the form
  await button(reader, /Плед/).click();
  await expect(heading(reader, "Щоб узяти подарунок", 3)).toBeVisible();
  await bothThemes(reader, "shared-wish");
  await button(reader, "Увійти з поштою").click();
  await expect(heading(reader, "Вхід")).toBeVisible();
  await button(reader, "Назад").click();
  await button(reader, "Назад").click();
  await expect(heading(reader, "Список: Оля")).toBeVisible();
  await button(reader, "Увійти").click();
  await button(reader, "Назад").click();
  await expect(heading(reader, "Список: Оля")).toBeVisible();
  await button(reader, "Увійти").click();
  await signUp(reader, "Перехожий");
  await expect(reader.getByText("Ти тут за посиланням.")).toBeVisible();
  await expect(button(reader, /Плед/)).toBeVisible();

  await button(page, "Скинути посилання").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Скинути посилання" }).click();
  await expect(page.getByLabel("Посилання", { exact: true })).not.toHaveValue(link);
  await expect(dialog(page)).toContainText("Нове посилання готове");
  await reader.reload();
  await expect(heading(reader, "Тут нічого немає")).toBeVisible();
  await reader.goto(link);
  await reader.reload();
  await expect(reader.getByText("Посилання не діє")).toBeVisible();
});

test("a password that was not saved on the way to a shared list says so (#36)", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await button(page, "Поділитися").click();
  await button(page, "Зробити доступним").click();
  const reader = await visitor(browser);
  await reader.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  const email = newEmail();
  await button(reader, "Увійти").click();
  await register(reader, email, "a-password-123");

  const saving = "**/auth/v1/user";
  await reader.route(saving, (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 500,
          headers: { "access-control-allow-origin": "*" },
          json: { code: 500, msg: "Internal" },
        })
      : route.continue(),
  );
  await confirm(reader, await emailCode(email));
  await expect(reader.getByRole("alert")).toHaveText("Щось пішло не так. Спробуй ще раз.");
  await expect(heading(reader, "Код із листа")).toBeVisible();

  await reader.unroute(saving);
  await button(reader, "Підтвердити").click();
  await expect(reader.getByText("Ти тут за посиланням.")).toBeVisible();
});
