import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  addWish,
  befriend,
  button,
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

const day = (fromNow: number) => {
  const date = new Date(Date.now() + fromNow * 86_400_000);
  return date.toISOString().slice(0, 10);
};
const confirmWith = (page: Page, name: string) =>
  page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
const question = (page: Page) => page.getByRole("alertdialog");
const participant = (page: Page, name: string) =>
  page.getByRole("region", { name: "Учасники" }).getByRole("listitem").filter({ hasText: name });

/** Fills in the form of a new event, up to who is invited. */
async function newEvent(page: Page, title: string, { santa }: { santa: boolean }) {
  await page.goto("/events/new");
  if (!santa) await page.getByRole("radio", { name: /^Свято/ }).check();
  await page.getByLabel("Назва").fill(title);
  await page.getByLabel("Коли").fill(day(30));
  await expect(page.getByLabel("Група")).toContainText("Сім’я");
}

async function openEvent(page: Page, title: string) {
  await page.goto("/events");
  await page.getByRole("link", { name: new RegExp(title) }).click();
  await expect(heading(page, title)).toBeVisible();
}

test("friends plan a birthday and chip in, and its person sees who comes but no pool (US6.1)", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await first.goto("/");
  await expect(first.getByText("Найближчих подій немає.")).toBeVisible();
  await first.getByRole("link", { name: "Усі події" }).click();
  await expect(heading(first, "Подій ще немає", 2)).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "events-empty");
  await first.getByRole("link", { name: "Нова подія" }).click();
  await expect(heading(first, "Нова подія")).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "event-new-santa");

  await newEvent(first, "День народження", { santa: false });
  // everyone in the group is asked, until someone turns out to be whom it is for
  await expect(first.getByRole("checkbox")).toHaveCount(2);
  await first.getByLabel("Для кого").selectOption({ label: "Оля" });
  await expect(first.getByRole("checkbox")).toHaveCount(1);
  await expect(first.getByRole("checkbox", { name: "Ірина" })).toBeChecked();
  await expect(first.getByText(/Оля побачить подію і хто прийде/)).toBeVisible();
  await first.getByLabel("Бюджет на подарунок").fill("1500");
  await first.getByLabel("Коли").fill(day(-3));
  await expect(first.getByText("Ця дата вже минула. Обери іншу.")).toBeVisible();
  await first.getByLabel("Коли").fill(day(30));
  await expectNoViolations(first);
  await picture(first, "event-new-occasion");
  await button(first, "Створити подію").click();
  await expectTold(first, "Створено");

  await expect(heading(first, "День народження")).toBeVisible();
  await expect(participant(first, "Ірина")).toContainText("без відповіді");
  await expect(first.getByText(/для: Оля.*до 1\s500\s₴.*ти організатор/)).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "event-organizer");

  // the person it is for
  await openEvent(page, "День народження");
  await expect(page.getByText("Це твоє свято. Тут видно, хто прийде.")).toBeVisible();
  await expect(page.getByText("Ти береш участь?")).toHaveCount(0);
  await expect(page.getByText(/1\s500/)).toHaveCount(0);
  await expectNoViolations(page);
  await picture(page, "event-honoree");

  // whoever is invited is told so on the home screen
  await second.goto("/");
  await second.getByRole("link", { name: /День народження.*відповісти/ }).click();
  await button(second, "Так").click();
  await expect(participant(second, "Ірина (ти)")).toContainText("іде");
  await expectNoViolations(second);
  await picture(second, "event-participant");
  await page.reload();
  await expect(participant(page, "Ірина")).toContainText("іде");
  const before = await page.getByRole("main").ariaSnapshot();

  await button(second, "Почати збір").click();
  await second.getByLabel("Що даруємо").fill("Квиток");
  await second.getByLabel("Скільки треба").fill("3000");
  await expect(dialog(second).getByLabel("Група")).toHaveCount(0);
  await dialog(second).getByRole("checkbox", { name: "Андрій" }).check();
  await expectNoViolations(second);
  await picture(second, "event-pool-start");
  await dialog(second).getByRole("button", { name: "Почати збір" }).click();
  await expect(heading(second, "Квиток")).toBeVisible();
  await second.getByRole("link", { name: "Подія: День народження" }).click();
  await expect(second.getByRole("link", { name: /Квиток/ })).toBeVisible();
  await first.reload();
  await expect(first.getByRole("link", { name: /Квиток/ })).toBeVisible();

  // the person it is for sees exactly what they saw before
  await page.reload();
  await expect(participant(page, "Ірина")).toContainText("іде");
  expect(await page.getByRole("main").ariaSnapshot()).toBe(before);

  await button(first, "Дії з подією").click();
  await button(first, "Змінити подію").click();
  await first.getByLabel("Назва").fill("Ювілей");
  await expectNoViolations(first);
  await picture(first, "event-edit");
  await button(first, "Зберегти").click();
  await expect(heading(first, "Ювілей")).toBeVisible();
  await button(first, "Дії з подією").click();
  await button(first, "Скасувати подію").click();
  await expect(question(first)).toContainText("Спільні збори, якщо вони є, триватимуть.");
  await confirmWith(first, "Скасувати подію");
  await expectTold(first, "Скасовано");
  await expect(first.getByText("Подію скасовано.")).toBeVisible();
  await expect(button(first, "Дії з подією")).toHaveCount(0);
  await second.goto("/events");
  await expect(second.getByRole("link", { name: /Ювілей.*скасовано/ })).toBeVisible();
  await expectNoViolations(second);
  await picture(second, "events-list");
});

/** Four people who all accepted; Olya runs it. */
async function santaOfFour(page: Page, browser: Browser) {
  const { first, second } = await party(page, browser);
  const third = await visitor(browser);
  await page.goto("/people");
  await page.getByRole("link", { name: /Сім’я Учасників/ }).click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  await third.goto(await page.getByLabel("Посилання").inputValue());
  await button(third, "Продовжити як гість").click();
  await third.getByLabel("Ім’я").fill("Дід");
  await button(third, "Приєднатися").click();
  await expect(heading(third, "🏡 Сім’я")).toBeVisible();

  await newEvent(page, "Новий рік", { santa: true });
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await button(page, "Створити подію").click();
  await expect(heading(page, "Новий рік")).toBeVisible();
  return { first, second, third };
}

const reveal = async (page: Page) => {
  await openEvent(page, "Новий рік");
  await button(page, "Показати").click();
  const card = page.getByRole("region", { name: "Кому ти даруєш" });
  await expect(card).toContainText("Твій отримувач");
  const name = ["Оля", "Андрій", "Ірина", "Дід"];
  const text = await card.innerText();
  return name.filter((each) => text.includes(each));
};

test("Secret Santa: everyone learns only their own giftee, and a leaver breaks the draw (US6)", async ({
  page,
  browser,
}) => {
  const { first, second, third } = await santaOfFour(page, browser);
  await expect(button(page, "Провести жеребкування")).toBeDisabled();
  await expect(page.getByText("Мають погодитися щонайменше троє.")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "santa-too-few");

  for (const who of [first, second, third]) {
    await openEvent(who, "Новий рік");
    await expect(who.getByText(/Жеребкування ще не було/)).toBeVisible();
    await button(who, "Так").click();
    await expect(button(who, "Так")).toHaveAttribute("aria-pressed", "true");
  }
  await expectNoViolations(third);
  await picture(third, "santa-waiting");
  await expect(third.getByText("Хто кому не дарує")).toHaveCount(0);

  // too many exclusions: nobody can give to Olya
  await page.reload();
  await expect(page.getByText("Погодилися: 4 з 4")).toBeVisible();
  for (const name of ["Андрій", "Ірина", "Дід"]) {
    await button(page, "Додати пару").click();
    await dialog(page).getByLabel("Перша людина").selectOption({ label: "Оля" });
    await dialog(page).getByLabel("Друга людина").selectOption({ label: name });
    if (name === "Дід") {
      await expectNoViolations(page);
      await picture(page, "santa-new-pair");
    }
    await button(page, "Додати").click();
    await expect(dialog(page)).toHaveCount(0);
  }
  await button(page, "Провести жеребкування").click();
  await expect(question(page)).toContainText("Беруть участь: 4.");
  await expect(question(page)).toContainText("зовсім мало вибору");
  await expectNoViolations(page);
  await picture(page, "santa-draw-question");
  await confirmWith(page, "Провести жеребкування");
  await expect(page.getByText(/З такими винятками скласти пари неможливо/)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "santa-impossible");
  for (const name of ["Ірина", "Дід"]) {
    await page
      .getByRole("listitem")
      .filter({ hasText: new RegExp(`(Оля і ${name}|${name} і Оля)`) })
      .getByRole("button")
      .click();
    await expect(page.getByText(new RegExp(`(Оля і ${name}|${name} і Оля)`))).toHaveCount(0);
  }
  await button(page, "Провести жеребкування").click();
  await confirmWith(page, "Провести жеребкування");
  await expectTold(page, "Жеребкування проведено");
  await expect(page.getByText(/Готово\. Кожен бачить лише свого отримувача/)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "santa-drawn-organizer");
  // to take an exclusion back would undo the draw, so it is asked first
  await page.getByRole("button", { name: /^Прибрати пару: (Оля і Андрій|Андрій і Оля)$/ }).click();
  await expect(question(page)).toContainText("Прибрати виняток?");
  await expect(question(page)).toContainText(/Оля і Андрій|Андрій і Оля/);
  await expect(question(page)).toContainText("жеребкування треба буде провести заново");
  await expectNoViolations(page);
  await confirmWith(page, "Скасувати");
  await expect(question(page)).toHaveCount(0);
  await first.goto("/events");
  await expect(
    first.getByRole("link", { name: /Новий рік.*жеребкування проведено/ }),
  ).toBeVisible();

  const given = [];
  for (const who of [page, first, second, third]) given.push(...(await reveal(who)));
  expect(given.toSorted()).toEqual(["Андрій", "Дід", "Ірина", "Оля"].toSorted());
  await expectNoViolations(third);
  await picture(third, "santa-open");
  await button(third, "Сховати").click();
  await expect(third.getByText("Твій отримувач")).toHaveCount(0);
  await expectNoViolations(third);
  await picture(third, "santa-closed");

  // a list of the giftee opens from the card
  await newList(first, "Мої бажання");
  await addWish(first, "Шарф");
  const santa = await whoGivesTo("Андрій", [page, second, third]);
  await santa.getByRole("link", { name: "Список: Мої бажання" }).click();
  await expect(heading(santa, "Список: Андрій")).toBeVisible();

  await openEvent(second, "Новий рік");
  await button(second, "Не зможу брати участь").click();
  await expect(question(second)).toContainText("Вийти з жеребкування?");
  await expectNoViolations(second);
  await picture(second, "santa-leave");
  await confirmWith(second, "Вийти з жеребкування");
  await expect(button(second, "Не зможу")).toHaveAttribute("aria-pressed", "true");
  await openEvent(third, "Новий рік");
  await expect(third.getByText(/Зачекай із подарунком/)).toBeVisible();
  await expect(third.getByText(/Пари треба скласти заново/)).toHaveCount(0);
  await expectNoViolations(third);
  await picture(third, "santa-wait");

  await page.goto("/events");
  await page.getByRole("link", { name: /Новий рік.*перекинути/ }).click();
  await expect(page.getByText(/Пари треба скласти заново/)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "santa-redraw");
  await button(page, "Перекинути заново").click();
  // Olya does not give to Andrii, so with three left the pairs would be known
  await expect(question(page)).toContainText("Коли вас лише троє");
  await confirmWith(page, "Перекинути заново");
  await expect(page.getByText(/скласти пари неможливо/)).toBeVisible();
  await page
    .getByRole("listitem")
    .filter({ hasText: /Оля і Андрій|Андрій і Оля/ })
    .getByRole("button")
    .click();
  await button(page, "Перекинути заново").click();
  await confirmWith(page, "Перекинути заново");
  await expect(page.getByText(/Готово\. Кожен бачить/)).toBeVisible();
});

async function whoGivesTo(name: string, people: Page[]): Promise<Page> {
  for (const page of people) if ((await reveal(page)).includes(name)) return page;
  throw new Error(`nobody gives to ${name}`);
}

test("a guest answers but cannot plan, and someone taken out sees the event no more", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");
  await newEvent(page, "Новосілля", { santa: false });
  await button(page, "Створити подію").click();
  await expect(heading(page, "Новосілля")).toBeVisible();
  await openEvent(friend, "Новосілля");
  await expect(button(friend, "Дії з подією")).toHaveCount(0);
  await expect(button(friend, "Покликати ще")).toHaveCount(0);

  await button(page, "Дії: Андрій").click();
  await button(page, "Прибрати з події").click();
  await confirmWith(page, "Прибрати з події");
  await expect(participant(page, "Андрій")).toHaveCount(0);
  await friend.reload();
  await expect(heading(friend, "Тут нічого немає")).toBeVisible();
  await expect(friend.getByText("Такої події немає, або тебе в ній уже немає.")).toBeVisible();
  await button(page, "Покликати ще").click();
  await dialog(page).getByRole("checkbox", { name: "Андрій" }).check();
  await button(page, "Покликати").click();
  await expect(participant(page, "Андрій")).toContainText("без відповіді");
  await friend.reload();
  await expect(heading(friend, "Новосілля")).toBeVisible();
});
