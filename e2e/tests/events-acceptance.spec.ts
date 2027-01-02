import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  addWish,
  button,
  chip,
  dialog,
  expectNoViolations,
  heading,
  newList,
  party,
  pickDay,
  picker,
  picture,
  santaCard,
  signUp,
} from "./people.js";

// so that a test, and not the service worker, answers instead of the API
test.use({
  locale: "uk-UA",
  storageState: { cookies: [], origins: [] },
  serviceWorkers: "block",
});
// three people sign up in most of these journeys
test.describe.configure({ timeout: 90_000 });

const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toISOString().slice(0, 10);
const confirmWith = (page: Page, name: string) =>
  page.getByRole("alertdialog").getByRole("button", { name, exact: true }).click();
const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function plan(page: Page, title: string, kind: RegExp) {
  await page.goto("/events/new");
  await page.getByRole("radio", { name: kind }).check();
  await page.getByLabel("Назва").fill(title);
  await pickDay(page, day(30));
}

/** A Secret Santa of three, run by Olya, which the other two accepted. Leaves its address. */
async function santaOfThree(page: Page, browser: Browser, title: string) {
  const { first, second } = await party(page, browser);
  await plan(page, title, /^Secret Santa/);
  await expect(picker(page, "Кого кличемо")).toHaveText(/(Андрій, Ірина|Ірина, Андрій)$/);
  await button(page, "Створити подію").click();
  await expect(heading(page, title)).toBeVisible();
  await expect(page).toHaveURL(/\/events\/[\da-f-]{36}$/);
  const address = page.url();
  for (const who of [first, second]) {
    await who.goto(address);
    await button(who, "Так").click();
    await expect(button(who, "Так")).toHaveAttribute("aria-pressed", "true");
    await expect(button(who, "Так")).toHaveAttribute("aria-busy", "false");
  }
  await page.reload();
  await expect(page.getByText("Погодилися: 3 з 3")).toBeVisible();
  return { first, second, address };
}

test("a draw or a giftee that does not get through can be asked for again (US6.2, US6.3)", async ({
  page,
  browser,
}) => {
  const { first, address } = await santaOfThree(page, browser, "Новий рік");
  const draws = /\/api\/events\/[^/]+\/draw$/;
  await page.route(draws, (route) => route.abort());
  await button(page, "Провести жеребкування").click();
  await confirmWith(page, "Провести жеребкування");
  await expect(page.getByRole("alert")).toHaveText("Щось пішло не так. Спробуй ще раз.");
  // nothing says that the pairs are drawn
  await expect(page.getByText(/^Готово/)).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Кому ти даруєш" })).toHaveCount(0);
  await expectNoViolations(page);
  await picture(page, "santa-draw-failed");
  await page.unroute(draws);
  await button(page, "Провести жеребкування").click();
  await confirmWith(page, "Провести жеребкування");
  await expect(page.getByText(/^Готово/)).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);

  const pairOf = /\/api\/events\/[^/]+\/my-giftee$/;
  await first.route(pairOf, (route) => route.abort());
  await first.goto(address);
  const card = first.getByRole("region", { name: "Кому ти даруєш" });
  // closed until it is touched, for who looks over the shoulder
  await expect(card).toContainText("Кому ти даруєш?");
  await expect(card).not.toContainText(/Оля|Ірина/);
  await santaCard(first).click();
  // it is tried a few times before anything is said
  await expect(card.getByRole("alert")).toBeVisible({ timeout: 20_000 });
  await expectNoViolations(first);
  await picture(first, "santa-giftee-failed");
  await first.unroute(pairOf);
  await button(first, "Спробувати ще раз").click();
  await expect(card).toContainText(/Твій отримувач\s*(Оля|Ірина)/);
  // whom the draw gave is chance, and of the two only Olya has a list
  const lists = card.getByRole("link");
  const noLists = card.getByText("Списків, які ти можеш бачити, поки немає.", { exact: true });
  if (await card.getByText("Оля", { exact: true }).isVisible()) {
    await expect(lists).toHaveText(["Відкрити список"]);
    await expect(noLists).toHaveCount(0);
  } else {
    await expect(noLists).toBeVisible();
    await expect(lists).toHaveCount(0);
  }
});

test("an answer to an event that was cancelled meanwhile says so, and shows it (US6.1)", async ({
  page,
  browser,
}) => {
  const { first, second, address } = await santaOfThree(page, browser, "Новий рік");
  await button(page, "Дії з подією").click();
  await button(page, "Скасувати подію").click();
  await confirmWith(page, "Скасувати подію");
  await expect(page.getByText("Подію скасовано.")).toBeVisible();

  // still open on the other screen
  await button(first, "Не зможу").click();
  await expect(first.getByText("Подію скасовано.")).toBeVisible();
  await expect(first.getByText("Ти береш участь?")).toHaveCount(0);
  await expectNoViolations(first);

  await second.goto("/events");
  await second.getByRole("link", { name: /Новий рік.*скасовано/ }).click();
  await expect(second).toHaveURL(address);
  await expect(second.getByRole("region", { name: "Кому ти даруєш" })).toHaveCount(0);
  await picture(second, "event-cancelled");
});

test("long names fit a narrow phone, in English too, and a past event can only be read", async ({
  page,
  browser,
}) => {
  const title = `${"Найдовша".repeat(14)} кінець`;
  const { first, second, address } = await santaOfThree(page, browser, title);
  await button(page, "Провести жеребкування").click();
  await confirmWith(page, "Провести жеребкування");
  await expect(page.getByText(/^Готово/)).toBeVisible();
  // whoever is drawn has two lists, one with a long name, so that the card always names it
  await newList(second, "Мої бажання");
  await newList(second, title);
  await newList(page, title);
  await addWish(page, "Чашка");

  await first.addInitScript(() => localStorage.setItem("present.lang", "en"));
  await first.setViewportSize({ width: 360, height: 740 });
  await first.goto(address);
  await expect(heading(first, title)).toBeVisible();
  await expect(first.getByText(/Secret Santa.*Organizer: Оля/)).toBeVisible();
  const closed = button(first, /^Who do you give to\? Tap when nobody is looking$/);
  await closed.click();
  await expect(first.getByRole("region", { name: "Who you give to" })).toContainText(
    /You give to\s*(Оля|Ірина)/,
  );
  await expect(first.getByRole("link", { name: `List: ${title}`, exact: true })).toBeVisible();
  expect(await fits(first)).toBe(true);
  await expectNoViolations(first);
  await picture(first, "santa-long-english");
  await button(first, "Taking part").click();
  await button(first, "I cannot take part").click();
  await expect(first.getByRole("alertdialog")).toContainText("Leave the draw?");
  expect(await fits(first)).toBe(true);
  await first.keyboard.press("Escape");
  await expect(first.getByRole("alertdialog")).toHaveCount(0);

  await first.goto("/events");
  await expect(first.getByRole("link", { name: /Найдовша.*3 people.*you are in/ })).toBeVisible();
  expect(await fits(first)).toBe(true);
  await chip(first, "Past").click();
  await expect(heading(first, "No past events", 2)).toBeVisible();
  await expectNoViolations(first);
  await picture(first, "events-past-empty-english");

  // the same event once its day is over, as the API would say it
  const over = { state: "past", date: day(-20) };
  await first.route(/\/api\/events$/, async (route) => {
    const response = await route.fetch();
    const events = (await response.json()) as object[];
    await route.fulfill({ response, json: events.map((event) => ({ ...event, ...over })) });
  });
  await first.route(/\/api\/events\/[\da-f-]{36}$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), ...over } });
  });
  await first.goto("/events");
  await expect(heading(first, "No events yet", 2)).toBeVisible();
  await chip(first, "Past").click();
  await first.getByRole("link", { name: /Найдовша/ }).click();
  await expect(first.getByText("This event is over. It can only be read.")).toBeVisible();
  await expect(button(first, "Taking part")).toHaveCount(0);
  // whom they gave to stays theirs to see
  await expect(closed).toBeVisible();
  expect(await fits(first)).toBe(true);
  await expectNoViolations(first);
  await picture(first, "event-past-english");
});

test("someone alone can plan their own celebration, and is told what will stay hidden", async ({
  page,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await plan(page, "Моє свято", /^Свято/);
  await page.getByLabel("Для кого").selectOption({ label: "Це моє свято" });
  await expect(page.getByText(/тобі ці збори не покажуть/)).toBeVisible();
  await page.getByLabel("Бюджет на подарунок").fill("багато");
  await button(page, "Створити подію").click();
  // a budget that is no amount keeps the form, and what was typed
  await expect(page).toHaveURL(/\/events\/new$/);
  await expect(page.getByLabel("Бюджет на подарунок")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Назва")).toHaveValue("Моє свято");
  await expectNoViolations(page);
  await picture(page, "event-new-alone");
  await page.getByLabel("Бюджет на подарунок").fill("");
  await button(page, "Створити подію").click();
  await expect(heading(page, "Моє свято")).toBeVisible();
  await expect(page.getByText("Поки нікого не покликано.")).toBeVisible();
  await expect(page.getByText("Ти береш участь?")).toHaveCount(0);
  await button(page, "Покликати ще").click();
  await expect(dialog(page).getByRole("checkbox")).toHaveCount(0);
  await expect(button(page, "Покликати")).toBeDisabled();
  await expectNoViolations(page);
});
