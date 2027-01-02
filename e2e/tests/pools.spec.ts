import { expect, test, type Page } from "@playwright/test";
import {
  addWish,
  bothThemes,
  button,
  chip,
  closeSheet,
  dialog,
  expectNoViolations,
  expectTold,
  heading,
  openList,
  party,
  picker,
  pickNames,
  picture,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });

// three people sign up in each of these journeys
test.describe.configure({ timeout: 90_000 });

const confirmWith = (page: Page, name: string) =>
  page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
const meter = (page: Page) => page.getByRole("meter", { name: "Зібрано" });
const together = async (page: Page) => {
  await page.goto("/gifting");
  await chip(page, "Разом").click();
};
/** Prices hold a no-break space, which a test would otherwise have to spell out. */
const sum = (text: string) => new RegExp(text.replaceAll(" ", String.raw`\s`));

test("friends chip in for a wish, and the recipient sees nothing (US5)", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Камера", async (form) => {
    await form.getByLabel("Ціна").fill("6500");
  });
  await addWish(page, "Плед");
  const before = await page.getByRole("main").ariaSnapshot();

  await first.goto("/gifting?tab=together");
  await expect(heading(first, "Спільних подарунків ще немає", 2)).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "pools-empty");

  await openList(first);
  await button(first, /Камера/).click();
  await button(first, "Скинутися разом").click();
  await expect(first.getByLabel("Скільки треба")).toHaveValue("6500");
  await expect(first.getByLabel("Група")).toContainText("Сім’я");
  await expect(dialog(first)).toContainText("Отримувач: Оля");
  await expect(dialog(first)).toContainText("Оля не побачить цей збір ніде.");
  await expect(button(first, "Почати збір")).toBeDisabled();
  // the recipient is not somebody to invite
  await picker(first, "Кого кличемо").click();
  await expect(first.getByRole("checkbox")).toHaveCount(1);
  await first.keyboard.press("Escape");
  await expect(first.getByRole("checkbox")).toHaveCount(0);
  await pickNames(first, "Кого кличемо", "Ірина");
  await expectNoViolations(first);
  await picture(first, "pool-start");
  await button(first, "Почати збір").click();

  await expectTold(first, "Створено");
  await expect(heading(first, "Камера")).toBeVisible();
  await expect(first.getByText(/Отримувач: Оля.*ти організатор/)).toBeVisible();
  await expect(meter(first)).toHaveAttribute("aria-valuenow", "0");
  await expect(first.getByText("Без фото")).toBeVisible();
  // nobody has pledged, so there is no money to note yet
  await expect(heading(first, "Чиї гроші отримано", 2)).toHaveCount(0);
  await expectNoViolations(first);
  await picture(first, "pool-new");

  // whoever was invited pledges right under the wish
  await openList(second);
  await bothThemes(second, "pool-tile");
  await button(second, /Разом.*Камера/).click();
  await chip(second, sum("^1 000 ₴")).click();
  await expect(second.getByLabel("Або інша сума, ₴")).toHaveValue("1000");
  await expectNoViolations(second);
  await picture(second, "pool-pledge");
  await button(second, sum("^Додати 1 000 ₴")).click();
  await expect(dialog(second)).toContainText("Внесок враховано.");
  await expect(dialog(second)).toContainText(sum("1 000 ₴ із 6 500 ₴"));
  await second.getByRole("link", { name: "Деталі збору" }).click();
  await expect(heading(second, "Камера")).toBeVisible();
  await expect(second.getByText("Гроші ще не передано")).toBeVisible();
  await button(second, "Змінити мій внесок").click();
  await second.getByLabel("Або інша сума, ₴").fill("0");
  await button(second, "Додати").click();
  await expect(second.getByText("Напиши суму числом, більшу за нуль.")).toBeVisible();
  await second.getByLabel("Або інша сума, ₴").fill("1500,50");
  await button(second, sum("^Зберегти 1 500,50 ₴")).click();
  await expectTold(second, "Внесок враховано");
  await expect(dialog(second)).toHaveCount(0);
  await expect(second.getByText(sum("Лишилося зібрати: 4 999,50 ₴"))).toBeVisible();
  await expectNoViolations(second);
  await picture(second, "pool-member");

  await first.reload();
  const money = first.getByRole("checkbox", { name: "Гроші отримано: Ірина", exact: true });
  await expect(first.getByRole("region", { name: "Чиї гроші отримано" })).toContainText(
    sum("1 500,50 ₴"),
  );
  await expect(first.getByRole("region", { name: "Учасники" })).not.toContainText("Ірина");
  await money.check();
  // by keyboard too; a press while the last one is still being saved does nothing
  for (const checked of [false, true]) {
    await expect(async () => {
      await money.press("Space");
      await expect(money).toBeChecked({ checked, timeout: 500 });
    }).toPass();
  }
  // whoever gave the money already is not asked for it again
  await openList(second);
  await button(second, /Разом.*Камера/).click();
  await expect(dialog(second)).toContainText("Твої гроші вже передано");
  // the organizer is told whose money they hold before leaving
  await button(first, "Дії зі збором").click();
  await button(first, "Вийти зі збору").click();
  await expect(first.getByRole("alertdialog")).toContainText(
    "У ньому є гроші, позначені як отримані.",
  );
  await expectNoViolations(first);
  await picture(first, "pool-leave-with-money");
  await confirmWith(first, "Скасувати");
  await closeSheet(first);
  await button(first, "Внести свою частку").click();
  await first.getByLabel("Або інша сума, ₴").fill("4999,50");
  await button(first, /^Додати 4/).click();
  await expect(first.getByText("Зібрано всю суму.")).toBeVisible();
  await expect(money).toBeChecked();
  await bothThemes(first, "pool-organizer");
  await first.goto("/gifting?tab=together");
  await first.getByRole("link", { name: /Камера.*зібрано/ }).click();
  await button(first, "Позначити купленим").click();
  await expect(first.getByText("Куплено. Дякуємо всім.")).toBeVisible();

  await second.getByRole("link", { name: "Деталі збору" }).click();
  await expect(heading(second, "Камера")).toBeVisible();
  await second.reload();
  await expect(second.getByText("Куплено. Дякуємо всім.")).toBeVisible();
  await bothThemes(second, "pool-bought");
  await expect(button(second, "Змінити мій внесок")).toHaveCount(0);
  // back to where they came from
  await second.getByRole("link", { name: "Назад" }).click();
  await expect(second).toHaveURL(/\/lists\//);
  // a finished pool is among what is over
  await second.goto("/gifting?tab=past");
  await expect(
    second.getByRole("link", { name: /Камера.*Отримувач: Оля, організує Андрій.*куплено/ }),
  ).toBeVisible();
  await expectNoViolations(second);
  await picture(second, "pools-list");

  // the recipient: the list, their gifts and the address of the pool
  await second.getByRole("link", { name: /Камера/ }).click();
  await expect(heading(second, "Камера")).toBeVisible();
  const address = second.url();
  await page.reload();
  await expect(button(page, /Камера/)).toBeVisible();
  await expect.poll(() => page.getByRole("main").ariaSnapshot()).toBe(before);
  await together(page);
  await expect(heading(page, "Спільних подарунків ще немає", 2)).toBeVisible();
  await page.goto(address);
  await expect(heading(page, "Тут нічого немає")).toBeVisible();
});

test("someone outside a pool sees only that the wish is taken, until it is cancelled", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  const third = await visitor(browser);
  await page.goto("/people");
  await page.getByRole("link", { name: /Сім’я \d+ люд/ }).click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  await third.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  await button(third, "Продовжити як гість").click();
  await third.getByLabel("Ім’я").fill("Дід Василь");
  await button(third, "Приєднатися").click();
  await expect(heading(third, "🏡 Сім’я")).toBeVisible();
  await page.goto("/lists");
  await page.getByRole("link", { name: /Мої бажання/ }).click();
  await addWish(page, "Камера");
  await addWish(page, "Плед");

  await openList(first);
  await button(first, /Камера/).click();
  await button(first, "Скинутися разом").click();
  // without a group there is no place for a guest
  await first
    .getByLabel("Група")
    .selectOption({ label: "Без групи (гості не зможуть брати участь)" });
  await picker(first, "Кого кличемо").click();
  await expect(first.getByRole("checkbox")).toHaveCount(1);
  await button(first, "Готово").click();
  await expect(first.getByRole("checkbox")).toHaveCount(0);
  await first.getByLabel("Група").selectOption({ label: "🏡 Сім’я" });
  await picker(first, "Кого кличемо").click();
  const guest = first.getByRole("checkbox", { name: /Дід Василь/ });
  await expect(guest).toContainText("Гість: тільки в межах «Сім’я»");
  await guest.check();
  await expectNoViolations(first);
  await picture(first, "people-choice");
  await button(first, "Готово").click();
  await expect(picker(first, "Кого кличемо")).toContainText("Дід Василь");
  await first.getByLabel("Скільки треба").fill("3000");
  await button(first, "Почати збір").click();
  await expect(heading(first, "Камера")).toBeVisible();

  await openList(second);
  const tile = button(second, /Купують разом.*Камера/);
  await expect(tile).toBeVisible();
  await chip(second, "Разом").click();
  await expect(button(second, /Плед/)).toHaveCount(0);
  await expectNoViolations(second);
  await picture(second, "pool-outside-list");
  await tile.click();
  await expect(dialog(second)).toContainText("Цю річ купують разом. Узяти окремо не можна.");
  await expect(button(second, "Подарую це")).toHaveCount(0);
  await expect(dialog(second)).not.toContainText("3 000");
  await expectNoViolations(second);

  // a guest takes part, and leaves
  await third.goto("/gifting");
  await expect(third.getByRole("link", { name: "До групи" })).toHaveAttribute("href", /\/groups\//);
  await expectNoViolations(third);
  await picture(third, "gifts-empty-guest");
  await third.getByRole("link", { name: "1 незавершений спільний збір" }).click();
  await expect(third.getByRole("link", { name: /Камера.*ще без внеску/ })).toBeVisible();
  await third.getByRole("link", { name: /Камера/ }).click();
  await button(third, "Внести свою частку").click();
  await button(third, sum("^Додати 500 ₴")).click();
  await expect(third.getByText("Внесок враховано.")).toBeVisible();
  await expectNoViolations(third);
  await picture(third, "pool-guest");
  await button(third, "Вийти зі збору").click();
  await confirmWith(third, "Вийти");
  await expectTold(third, "Готово, тебе там більше немає");
  await expect(heading(third, "Спільних подарунків ще немає", 2)).toBeVisible();
  await expect(third.getByText("Коли тебе покличуть у збір")).toBeVisible();

  await first.reload();
  await expect(first.getByText("Поза збором")).toBeVisible();
  await expect(meter(first)).toHaveAttribute("aria-valuenow", "0");
  await button(first, "Дії зі збором").click();
  await expectNoViolations(first);
  await picture(first, "pool-menu");
  await button(first, "Покликати ще").click();
  await dialog(first).getByRole("checkbox", { name: "Ірина" }).check();
  await button(first, "Покликати").click();
  await expect(dialog(first)).toHaveCount(0);
  await expect(first.getByText("Ірина")).toBeVisible();
  await button(first, "Дії зі збором").click();
  await button(first, "Змінити суму").click();
  await first.getByLabel("Сума, ₴").fill("3500");
  await button(first, "Зберегти").click();
  await expect(first.getByText(sum("із 3 500 ₴"))).toBeVisible();
  await button(first, "Дії зі збором").click();
  await button(first, "Скасувати збір").click();
  await confirmWith(first, "Скасувати збір");
  await expectTold(first, "Скасовано");
  await expect(first.getByText("Збір скасовано, і річ звільнилася.")).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "pool-cancelled");
  await first.getByRole("link", { name: "Відкрити список" }).click();
  await button(first, /Камера/).click();
  await expect(button(first, "Подарую це")).toBeVisible();
});

test("a present that is on no list is collected for too, and passes on", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await openList(first);
  await button(first, "Зібрати разом на інше").click();
  await first.getByLabel("Що даруємо").fill("Квиток на концерт");
  await first.getByLabel("Скільки треба").fill("сто");
  await pickNames(first, "Кого кличемо", "Ірина");
  await button(first, "Почати збір").click();
  await expect(first.getByText("Напиши суму числом, більшу за нуль.")).toBeVisible();
  await first.getByLabel("Скільки треба").fill("3000");
  await expectNoViolations(first);
  await picture(first, "pool-start-free");
  await button(first, "Почати збір").click();
  await expect(heading(first, "Квиток на концерт")).toBeVisible();

  await button(first, "Дії зі збором").click();
  await button(first, "Вийти зі збору").click();
  await confirmWith(first, "Вийти");
  await expect(heading(first, "Спільних подарунків ще немає", 2)).toBeVisible();

  await together(second);
  await second.getByRole("link", { name: /Квиток на концерт.*ти організатор/ }).click();
  await expect(button(second, "Позначити купленим")).toBeVisible();
  await expectNoViolations(second);
});

test("a part of the wish goes while a pool is being started: it is said, and what is left can be taken", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Келихи", async (form) => {
    await form.getByLabel("Кількість").fill("2");
  });
  await openList(first);
  await button(first, /Келихи/).click();
  await button(first, "Скинутися разом").click();
  await first.getByLabel("Скільки треба").fill("900");
  await expect(first.getByText("Познач хоча б одну людину.")).toBeVisible();
  await pickNames(first, "Кого кличемо", "Ірина");

  await openList(second);
  await button(second, /Келихи/).click();
  await button(second, "Подарую це").click();
  await expect(dialog(second)).toContainText("Ти це даруєш.");

  await button(first, "Почати збір").click();
  await expect(dialog(first).getByRole("alert")).toHaveText(
    "Щойно хтось узяв це, повністю або частково. Подивись, чи щось лишилося.",
  );
  await expect(button(first, "Почати збір")).toHaveCount(0);
  await button(first, "Подарую це").click();
  await expect(dialog(first)).toContainText("Ти це даруєш.");
  await expect(dialog(first).getByRole("alert")).toHaveCount(0);
});

test("a pledge under the wish to a pool that has just been bought is refused aloud", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Камера");
  await openList(first);
  await button(first, /Камера/).click();
  await button(first, "Скинутися разом").click();
  await first.getByLabel("Скільки треба").fill("300");
  await pickNames(first, "Кого кличемо", "Ірина");
  await button(first, "Почати збір").click();
  await expect(heading(first, "Камера")).toBeVisible();

  await openList(second);
  await button(second, /Камера/).click();
  // all that is missing, when that is less than the usual sum
  await expect(second.getByLabel("Або інша сума, ₴")).toHaveValue("300");
  await button(first, "Позначити купленим").click();
  await expect(first.getByText("Куплено. Дякуємо всім.")).toBeVisible();
  await button(second, sum("^Додати 300 ₴")).click();
  await expect(dialog(second).getByRole("alert")).toHaveText("Збір уже завершено або скасовано.");
  await expect(dialog(second)).toContainText("Куплено. Дякуємо всім.");
});

test("a pledge by someone who was removed meanwhile says that the pool is closed to them", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Намет");
  await openList(first);
  await button(first, /Намет/).click();
  await button(first, "Скинутися разом").click();
  await first.getByLabel("Скільки треба").fill("300");
  await pickNames(first, "Кого кличемо", "Ірина");
  await button(first, "Почати збір").click();
  await expect(heading(first, "Намет")).toBeVisible();

  await openList(second);
  await button(second, /Намет/).click();
  await expect(second.getByLabel("Або інша сума, ₴")).toHaveValue("300");
  await button(first, "Дії: Ірина").click();
  await button(first, "Прибрати зі збору").click();
  await confirmWith(first, "Прибрати зі збору");
  await expect(button(first, "Дії: Ірина")).toHaveCount(0);
  await button(second, sum("^Додати 300 ₴")).click();
  await expect(dialog(second).getByRole("alert")).toHaveText("Цей збір тобі вже недоступний.");
  await expect(second.getByLabel("Або інша сума, ₴")).toHaveCount(0);
});
