import { expect, test, type Browser, type Page } from "@playwright/test";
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
  openList,
  party,
  pickDay,
  picker,
  pickNames,
  picture,
  santaCard,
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
  await pickDay(page, day(30));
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
  await expect(first.getByRole("link", { name: "Нова подія" })).toHaveCount(0);
  await first.getByRole("link", { name: "Створити подію" }).click();
  await expect(heading(first, "Нова подія")).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "event-new-santa");

  await newEvent(first, "День народження", { santa: false });
  // everyone in the group is asked, until someone turns out to be whom it is for
  const invited = picker(first, "Кого кличемо");
  await expect(invited).toHaveText(/Ірина, Оля$/);
  await first.getByLabel("Для кого").selectOption({ label: "Оля" });
  await expect(invited).toHaveText(/Кого кличемоІрина$/);
  await expect(first.getByText(/Оля побачить подію й тих, хто прийде/)).toBeVisible();
  await first.getByLabel("Бюджет на подарунок").fill("1500");
  await expectNoViolations(first);
  await picture(first, "event-new-occasion");
  await button(first, "Створити подію").click();
  await expectTold(first, "Створено");

  await expect(heading(first, "День народження")).toBeVisible();
  await expect(participant(first, "Ірина")).toContainText("без відповіді");
  // who has answered stands before who has not
  await expect(first.getByRole("region", { name: "Учасники" }).getByRole("listitem")).toContainText(
    ["іде", "без відповіді"],
  );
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
  await expect(heading(second, "На що збираємо", 3)).toBeVisible();
  await expectNoViolations(second);
  await picture(second, "event-pool-subject");
  await button(second, "Щось інше").click();
  await second.getByLabel("Що даруємо").fill("Квиток");
  await second.getByLabel("Скільки треба").fill("3000");
  await expect(dialog(second).getByLabel("Група")).toHaveCount(0);
  await pickNames(second, "Кого кличемо", "Андрій");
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
  // by its name, because the menu that led to it is still fading out
  await expect(first.getByRole("dialog", { name: "Змінити подію" })).toContainText(
    /Що плануємо\s*Свято\s*Група\s*🏡 Сім’я\s*Для кого\s*Оля\s*Після створення не змінюється/,
  );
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
  await page.getByRole("link", { name: /Сім’я \d+ люд/ }).click();
  await button(page, "Запросити").click();
  await button(page, "Створити посилання").click();
  await third.goto(await page.getByLabel("Посилання", { exact: true }).inputValue());
  await button(third, "Продовжити як гість").click();
  await third.getByLabel("Ім’я").fill("Дід");
  await button(third, "Приєднатися").click();
  await expect(heading(third, "🏡 Сім’я")).toBeVisible();

  await newEvent(page, "Новий рік", { santa: true });
  for (const name of ["Андрій", "Дід", "Ірина"]) {
    await expect(picker(page, "Кого кличемо")).toContainText(name);
  }
  await button(page, "Створити подію").click();
  await expect(heading(page, "Новий рік")).toBeVisible();
  return { first, second, third };
}

test("a wish from a list is bought together in an event, and nobody else can take it (#23)", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  for (const title of ["Камера", "Плед", "Гра"]) await addWish(page, title);
  await openList(second);
  await button(second, /Гра/).click();
  await button(second, "Подарую це").click();
  await expect(dialog(second)).toContainText("Ти це даруєш.");

  await newEvent(first, "День народження", { santa: false });
  await first.getByLabel("Для кого").selectOption({ label: "Оля" });
  await button(first, "Створити подію").click();
  await expect(heading(first, "День народження")).toBeVisible();
  await button(first, "Почати збір").click();
  await button(first, "Бажання зі списку").click();
  await expect(heading(first, "Яке саме бажання", 3)).toBeVisible();
  const wish = (title: string) => dialog(first).getByRole("button", { name: title });
  await expect(wish("Плед")).toBeVisible();
  // what somebody gives already cannot be collected for
  await expect(wish("Гра")).toHaveCount(0);
  await bothThemes(first, "event-pool-wishes");
  await wish("Камера").click();
  await expect(dialog(first)).toContainText("Отримувач: Оля");
  await first.getByLabel("Скільки треба").fill("6500");
  await expectNoViolations(first);
  await picture(first, "event-pool-wish");

  // someone else takes it meanwhile: another one can be chosen
  await openList(second);
  await button(second, /Камера/).click();
  await button(second, "Подарую це").click();
  await expect(dialog(second)).toContainText("Ти це даруєш.");
  await pickNames(first, "Кого кличемо", "Ірина");
  await dialog(first).getByRole("button", { name: "Почати збір" }).click();
  await expect(dialog(first).getByRole("alert")).toHaveText(
    "Щойно хтось узяв це, повністю або частково. Подивись, чи щось лишилося.",
  );
  await expect(wish("Камера")).toHaveCount(0);
  await wish("Плед").click();
  await expect(dialog(first).getByRole("alert")).toHaveCount(0);
  await first.getByLabel("Скільки треба").fill("2400");
  await pickNames(first, "Кого кличемо", "Ірина");
  await dialog(first).getByRole("button", { name: "Почати збір" }).click();
  await expect(heading(first, "Плед")).toBeVisible();
  await first.getByRole("link", { name: "Подія: День народження" }).click();
  await expect(first.getByRole("link", { name: /Плед.*ти організатор/ })).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "event-pool");

  await openEvent(second, "День народження");
  await expect(second.getByRole("link", { name: /Плед.*організує Андрій/ })).toBeVisible();
  await openList(second);
  await expect(button(second, /Разом.*Плед/)).toBeVisible();
  // whoever it is for sees the same event and the same free wish
  await openEvent(page, "День народження");
  await expect(page.getByRole("main")).not.toContainText("Плед");
});

const theCard = (page: Page) => page.getByRole("region", { name: "Кому ти даруєш" });
const names = ["Оля", "Андрій", "Ірина", "Дід"];

const reveal = async (page: Page) => {
  await openEvent(page, "Новий рік");
  // the organizer comes to their card from the screen where they draw
  const toCard = page.getByRole("link", { name: "Побачити отримувача" });
  if (await toCard.isVisible()) await toCard.click();
  await santaCard(page).click();
  await expect(theCard(page)).toContainText("Твій отримувач");
  const text = await theCard(page).innerText();
  return names.filter((each) => text.includes(each));
};

const pairs = (page: Page) => page.getByRole("dialog", { name: "Хто кому не дарує" });
const removePair = (page: Page, one: string, other: string) =>
  pairs(page).getByRole("button", {
    name: new RegExp(`^Прибрати пару: (${one} і ${other}|${other} і ${one})$`),
  });
async function takeApart(page: Page, one: string, other: string) {
  // the change before this one is over
  await expect(removePair(page, one, other)).toHaveAttribute("aria-busy", "false");
  await removePair(page, one, other).click();
  await expect(removePair(page, one, other)).toHaveCount(0);
}
async function closePairs(page: Page) {
  await pairs(page).getByRole("button", { name: "Готово" }).click();
  await expect(dialog(page)).toHaveCount(0);
}

test("Secret Santa: everyone learns only their own giftee, and a leaver breaks the draw (US6)", async ({
  page,
  browser,
}) => {
  // four people, and each screen of the draw in both themes
  test.setTimeout(180_000);
  const { first, second, third } = await santaOfFour(page, browser);
  await expect(button(page, "Провести жеребкування")).toBeDisabled();
  await expect(page.getByText("Мають погодитися щонайменше троє.")).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "santa-too-few");

  for (const who of [first, second, third]) {
    if (who === third) {
      // whoever would be left out is named
      await page.reload();
      await button(page, "Провести жеребкування").click();
      await expect(question(page)).toContainText(
        "Беруть участь 3 людини. Без відповіді: Дід. У жеребкування ця людина не потрапить.",
      );
      await expectNoViolations(page);
      await picture(page, "santa-silent");
      await confirmWith(page, "Скасувати");
    }
    await openEvent(who, "Новий рік");
    await expect(who.getByText(/Жеребкування ще не було/)).toBeVisible();
    await button(who, "Так").click();
    await expect(button(who, "Так")).toHaveAttribute("aria-pressed", "true");
    // the button shows the answer before the API has it
    await expect(button(who, "Так")).toHaveAttribute("aria-busy", "false");
  }
  await expectNoViolations(third);
  await picture(third, "santa-waiting");
  await expect(third.getByText("Хто кому не дарує")).toHaveCount(0);

  // too many exclusions: nobody can give to Olya
  await page.reload();
  await expect(page.getByText("Погодилися: 4 з 4")).toBeVisible();
  await button(page, "Змінити").click();
  await expect(pairs(page)).toContainText("Пар ще немає.");
  const pair = page.getByRole("dialog", { name: "Нова пара" });
  const add = pair.getByRole("button", { name: "Додати", exact: true });
  for (const name of ["Андрій", "Ірина", "Дід"]) {
    await pairs(page).getByRole("button", { name: "Додати пару" }).click();
    await expect(add).toBeDisabled();
    await pair.getByRole("checkbox", { name: "Оля" }).check();
    await pair.getByRole("checkbox", { name }).check();
    if (name === "Дід") {
      await expectNoViolations(page);
      await picture(page, "santa-new-pair");
    }
    await add.click();
    await expect(pair).toHaveCount(0);
    await expect(removePair(page, "Оля", name)).toBeVisible();
  }
  await expectNoViolations(page);
  await picture(page, "santa-exclusions");
  await closePairs(page);
  await button(page, "Провести жеребкування").click();
  await expect(question(page)).toContainText("Беруть участь 4 людини.");
  await expect(question(page)).not.toContainText("Без відповіді");
  await expect(question(page)).toContainText("зовсім мало вибору");
  await expectNoViolations(page);
  await picture(page, "santa-draw-question");
  await confirmWith(page, "Провести жеребкування");
  const refused = page.getByRole("alert");
  await expect(refused).toContainText("З такими винятками скласти пари неможливо");
  await expectNoViolations(page);
  await picture(page, "santa-impossible");
  await refused.getByRole("button", { name: "Змінити" }).click();
  for (const name of ["Ірина", "Дід"]) await takeApart(page, "Оля", name);
  await closePairs(page);
  // what was said of the old exclusions is gone with them
  await expect(refused).toHaveCount(0);
  await button(page, "Провести жеребкування").click();
  await confirmWith(page, "Провести жеребкування");
  await expectTold(page, "Жеребкування проведено");
  await expect(page.getByText(/Готово\. Кожен бачить лише свого отримувача/)).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "santa-drawn-organizer");
  // to take an exclusion back would undo the draw, so it is asked first
  await button(page, "Змінити").click();
  await removePair(page, "Оля", "Андрій").click();
  await expect(question(page)).toContainText("Прибрати виняток?");
  await expect(question(page)).toContainText(/Оля і Андрій|Андрій і Оля/);
  await expect(question(page)).toContainText("жеребкування треба буде провести заново");
  await expectNoViolations(page);
  await confirmWith(page, "Скасувати");
  await expect(question(page)).toHaveCount(0);
  await closePairs(page);
  await first.goto("/events");
  await expect(
    first.getByRole("link", { name: /Новий рік.*жеребкування проведено/ }),
  ).toBeVisible();

  const given = [];
  for (const who of [page, first, second, third]) given.push(...(await reveal(who)));
  expect(given.toSorted()).toEqual(["Андрій", "Дід", "Ірина", "Оля"].toSorted());
  await keepsTheSecret(third);

  // a list of the giftee opens from the card
  await newList(first, "Мої бажання");
  await addWish(first, "Шарф");
  const santa = await whoGivesTo("Андрій", [page, second, third]);
  await santa.getByRole("link", { name: "Відкрити список" }).click();
  await expect(heading(santa, "Список: Андрій")).toBeVisible();

  await openEvent(second, "Новий рік");
  await button(second, "Участь").click();
  await expectNoViolations(second);
  await picture(second, "santa-menu");
  await button(second, "Не зможу брати участь").click();
  await expect(question(second)).toContainText("Вийти з жеребкування?");
  await expectNoViolations(second);
  await picture(second, "santa-leave");
  await confirmWith(second, "Вийти з жеребкування");
  await expectTold(second, "Готово, тебе там більше немає");
  await expect(santaCard(second)).toHaveCount(0);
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
  await page.getByRole("alert").getByRole("button", { name: "Змінити" }).click();
  await takeApart(page, "Оля", "Андрій");
  await closePairs(page);
  await button(page, "Перекинути заново").click();
  await confirmWith(page, "Перекинути заново");
  await expect(page.getByText(/Готово\. Кожен бачить/)).toBeVisible();

  // the card of the organizer is a step of its own, and back leads to where they draw
  await page.getByRole("link", { name: "Побачити отримувача" }).click();
  await expect(page).toHaveURL(/\?view=card$/);
  await expect(heading(page, "Новий рік")).toBeFocused();
  await expect(santaCard(page)).toBeVisible();
  await expect(button(page, "Перекинути заново")).toHaveCount(0);
  await expectNoViolations(page);
  await picture(page, "santa-organizer-card");
  await page.getByRole("link", { name: "Назад" }).click();
  await expect(button(page, "Перекинути заново")).toBeVisible();
  await expect(santaCard(page)).toHaveCount(0);
  await page.goto(`${page.url()}?view=card`);
  await button(page, "Участь").click();
  await button(page, "Не зможу брати участь").click();
  await confirmWith(page, "Вийти з жеребкування");
  await expect(page.getByText(/Пари треба скласти заново/)).toBeVisible();
  await expect(page).not.toHaveURL(/view=card/);
  await expect(page.getByRole("link", { name: "Побачити отримувача" })).toHaveCount(0);
});

/** Until the card is touched, nobody is named on it or asked for; the keyboard opens it too. */
async function keepsTheSecret(page: Page) {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/my-giftee")) asked.push(request.url());
  });
  const named = new RegExp(names.join("|"));
  await openEvent(page, "Новий рік");
  await expect(santaCard(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(asked).toEqual([]);
  await expect(theCard(page)).not.toContainText(named);
  const color = page.locator('meta[name="theme-color"]');
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(122, 31, 43)");
    await expect(color).toHaveAttribute("content", "#7a1f2b");
    await expectNoViolations(page);
    await picture(page, `santa-closed-${colorScheme}`);

    await santaCard(page).focus();
    await page.keyboard.press(colorScheme === "light" ? "Enter" : "Space");
    await expect(theCard(page)).toBeFocused();
    await expect(theCard(page).getByRole("status")).toContainText(
      new RegExp(`Твій отримувач\\s*(${names.join("|")})`),
    );
    // at once, without a flip
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await expectNoViolations(page);
    await picture(page, `santa-open-${colorScheme}`);
    await button(page, "Сховати").click();
    await expect(santaCard(page)).toBeFocused();
    await expect(theCard(page)).not.toContainText(named);
  }
  expect(asked).not.toEqual([]);
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/events");
  await expect(color).toHaveAttribute("content", "#ffffff");
}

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
