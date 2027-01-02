import { expect, test, type Page } from "@playwright/test";
import {
  button,
  closeSheet,
  dialog,
  expectNoSidewaysScroll,
  expectNoViolations,
  heading,
  picture,
  signUp,
  visitor,
} from "./people.js";

// #16: the same screens on a tablet, in a window and on a very wide screen.

test.use({ locale: "uk-UA" });

const nav = (page: Page) => page.getByRole("navigation", { name: "Головне меню" });
const create = (page: Page) => nav(page).getByRole("button", { name: "Створити", exact: true });
const tabs = ["Головна", "Списки", "Дарую", "Люди"];

test("the rail has the name, four links and the button; on a tablet only icons with names", async ({
  page,
}) => {
  await page.goto("/lists");
  await expect(heading(page, "Списки")).toBeVisible();
  await expect(nav(page).getByText("present", { exact: true })).toBeVisible();
  await expect(nav(page).getByRole("link")).toHaveText(tabs);
  await expect(nav(page).getByRole("link", { name: "Списки" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(await create(page).boundingBox()).toMatchObject({ x: 16, width: 200, height: 56 });

  await page.setViewportSize({ width: 834, height: 1112 });
  expect(await nav(page).boundingBox()).toMatchObject({ x: 0, y: 0, width: 80, height: 1112 });
  await expect(nav(page).getByText("present", { exact: true })).toBeHidden();
  for (const name of tabs) {
    const link = nav(page).getByRole("link", { name, exact: true });
    expect((await link.boundingBox())?.width, name).toBe(56);
  }
  expect(await create(page).boundingBox()).toMatchObject({ width: 56, height: 56 });

  // the keyboard goes down the rail: the links, then the button
  await nav(page).getByRole("link", { name: "Головна" }).focus();
  for (const name of tabs.slice(1)) {
    await page.keyboard.press("Tab");
    await expect(nav(page).getByRole("link", { name })).toBeFocused();
  }
  await page.keyboard.press("Tab");
  await expect(create(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog(page).getByRole("button", { name: /^Бажання/ })).toBeVisible();
  await expectNoViolations(page);
  await picture(page, "create-834");
  await page.keyboard.press("Escape");
  await expect(create(page)).toBeFocused();
});

test.describe("with data of its own", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  // several people sign up, and many screens are looked at
  test.describe.configure({ timeout: 180_000 });

  test("a menu beside the rail makes things over the screen", async ({ page }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await page.goto("/gifting?tab=past");
    const chosen = button(page, "Минулі");
    await expect(chosen).toHaveAttribute("aria-pressed", "true");

    await create(page).focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem")).toHaveText([
      /^Бажання/,
      /^Список/,
      /^Подію/,
      /^Групу/,
    ]);
    await expect.poll(async () => Math.round((await menu.boundingBox())?.x ?? 0)).toBe(248);
    await expectNoViolations(page);
    await picture(page, "create-1280");
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(create(page)).toBeFocused();
    await expect(chosen).toHaveAttribute("aria-pressed", "true");

    await create(page).click();
    await menu.getByRole("menuitem", { name: /^Бажання/ }).click();
    await expect(page.getByLabel("Назва")).toBeVisible();
    await closeSheet(page);
    await expect(create(page)).toBeFocused();

    // the form closes by itself when its work is done, and the new list is where the person is
    await create(page).click();
    await menu.getByRole("menuitem", { name: /^Список/ }).click();
    await page.getByLabel("Назва").fill("Для дому");
    await button(page, "Далі: хто бачить").click();
    await button(page, "Створити список").click();
    await expect(heading(page, "Для дому")).toBeFocused();
    await expect(dialog(page)).toHaveCount(0);
    await create(page).click();
    await menu.getByRole("menuitem", { name: /^Групу/ }).click();
    await page.getByLabel("Назва").fill("Сім’я");
    await page.getByRole("radio", { name: "Дім" }).check();
    await button(page, "Створити групу").click();
    await expect(heading(page, "🏡 Сім’я")).toBeFocused();
    await expect(dialog(page)).toHaveCount(0);
    await page.goBack();
    await expect(heading(page, "Для дому")).toBeVisible();
    await page.goBack();
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
  });

  test("every main screen fits its window, in columns that are read one after the other", async ({
    page,
    browser,
  }) => {
    const screens = await furnish(page, browser);
    for (const [name, path] of Object.entries(screens)) {
      await test.step(name, async () => {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        await expect(page.getByRole("heading", { name: "Нічого немає" })).toHaveCount(0);
        for (const width of [834, 1024, 1280, 1600]) {
          await page.setViewportSize({ width, height: width === 834 ? 1112 : 800 });
          await expectNoSidewaysScroll(page);
          if (width !== 1024) await picture(page, `${name}-${width}`);
        }
        await page.setViewportSize({ width: 1280, height: 800 });
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          await expectNoViolations(page);
        }
        if (twoColumns.includes(name)) expect(await columnsOf(page), name).toMatch(/^L+R+$/);
      });
    }

    await page.goto("/");
    const birthday = page.getByRole("link", { name: /Андрій.*День народження/ });
    expect((await birthday.boundingBox())?.height).toBe(620);

    // two in a line
    await page.goto("/events");
    const rows = page.getByRole("main").getByRole("listitem");
    await expect(rows).toHaveCount(2);
    const [left, right] = [await rows.first().boundingBox(), await rows.last().boundingBox()];
    expect(right).toMatchObject({ y: left?.y, width: left?.width });

    // a grid of wishes alone goes on to 1320 px
    const frame = async (width: number) => {
      await page.setViewportSize({ width, height: 800 });
      return (await page.getByRole("main").boundingBox())?.width;
    };
    expect([await frame(1280), await frame(1600)]).toEqual([1000, 1000]);
    await page.goto(screens["own-list"]);
    await expect(heading(page, "Мої бажання")).toBeVisible();
    const inLine = () =>
      page
        .getByRole("main")
        .getByRole("list")
        .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    expect([await frame(1600), await inLine()]).toEqual([1320, 6]);
    expect([await frame(1280), await inLine()]).toEqual([1000, 4]);
    expect([await frame(834), await inLine()]).toEqual([754, 3]);
  });
});

test("nothing lies under the notch of a phone held sideways (#47)", async ({ page }) => {
  const browser = await page.context().newCDPSession(page);
  const insets = { top: 0, right: 47, bottom: 21, left: 47 };
  await browser.send("Emulation.setSafeAreaInsetsOverride", { insets });
  // with the rail, and on a smaller phone with the bar
  for (const width of [844, 740]) {
    await page.setViewportSize({ width, height: 390 });
    await page.goto("/lists");
    await expect(heading(page, "Списки")).toBeVisible();
    const inside = page.locator("nav a:visible, nav button:visible, main h1, main button:visible");
    for (const each of await inside.all()) {
      const box = await each.boundingBox();
      expect(box?.x, String(width)).toBeGreaterThanOrEqual(47);
      expect((box?.x ?? 0) + (box?.width ?? 0), String(width)).toBeLessThanOrEqual(width - 47);
    }
  }
});

const twoColumns = ["home", "group", "pool", "event", "santa", "event-new", "people"];

/** Which column each thing that takes the keyboard is in, in its order, under the header. */
const columnsOf = (page: Page) =>
  page.evaluate(() => {
    const main = document.querySelector("main");
    if (!main) return "";
    const { left, width } = main.getBoundingClientRect();
    return [...main.querySelectorAll("a[href], button, input, select, textarea")]
      .filter((each) => each.checkVisibility() && !each.closest("header"))
      .map((each) => (each.getBoundingClientRect().left < left + width / 2 ? "L" : "R"))
      .join("");
  });

/** A call to the API as whoever is signed in on the page. */
async function call(page: Page, method: string, path: string, data?: object) {
  const token = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((name) => name.endsWith("-auth-token")) ?? "";
    return (JSON.parse(localStorage.getItem(key) ?? "{}") as { access_token?: string })
      .access_token;
  });
  const headers = { authorization: `Bearer ${token}` };
  const answer = await page.request.fetch(`/api/${path}`, { method, headers, data });
  expect(answer.ok(), `${method} ${path}: ${await answer.text()}`).toBe(true);
  return JSON.parse((await answer.text()) || "{}") as { id: string; token: string };
}

/** Something on every screen: a friend with a birthday soon, lists, a gift, a pool, two events. */
async function furnish(owner: Page, browser: Parameters<typeof visitor>[0]) {
  const people = [owner, await visitor(browser), await visitor(browser)] as const;
  const names = ["Оля", "Андрій", "Ірина"];
  for (const [index, person] of people.entries()) {
    await person.goto("/");
    await signUp(person, names[index] ?? "");
  }
  const [, friend, other] = people;
  const soon = new Date(Date.now() + 12 * 86_400_000);
  const birthday = { day: soon.getUTCDate(), month: soon.getUTCMonth() + 1 };
  const { id: friendId } = await call(friend, "PATCH", "me", { birthday });
  const { id: otherId } = await call(other, "PATCH", "me", { locale: "uk" });
  const { id: groupId } = await call(owner, "POST", "groups", { name: "Сім’я", emoji: "🏡" });
  const invite = await call(owner, "POST", `groups/${groupId}/invites`, {});
  for (const person of [friend, other]) {
    await call(person, "POST", "invites/accept", { token: invite.token });
  }
  const list = async (person: Page, title: string, wishes: string[]) => {
    const audience = { visibility: "connections" };
    const made = await call(person, "POST", "wishlists", { title, audience });
    const items = [];
    for (const wish of wishes) {
      items.push(await call(person, "POST", `wishlists/${made.id}/items`, { title: wish }));
    }
    return { ...made, items };
  };
  const own = await list(owner, "Мої бажання", ["Плед", "Лампа"]);
  const theirs = await list(friend, "Хочу", ["Чашка", "Книга", "Гра"]);
  for (const item of theirs.items.slice(0, 2)) {
    const claim = { quantity: 1, showName: false, status: "reserved" };
    await call(owner, "PUT", `items/${item.id}/claim`, claim);
  }
  const date = soon.toISOString().slice(0, 10);
  const pool = await call(owner, "POST", "pools", {
    recipientId: friendId,
    title: "Квиток на концерт",
    target: { minor: 300_000, currency: "UAH" },
    groupId,
    people: [otherId],
  });
  const event = { date, budget: null, groupId, people: [otherId] };
  const party = await call(owner, "POST", "events", {
    ...event,
    type: "occasion",
    title: "День народження",
    honoreeId: friendId,
  });
  const santa = await call(owner, "POST", "events", {
    ...event,
    people: [friendId, otherId],
    type: "secret_santa",
    title: "Новий рік",
  });
  for (const person of [friend, other]) {
    await call(person, "PUT", `events/${santa.id}/rsvp`, { answer: "yes" });
  }
  await call(owner, "POST", `events/${santa.id}/draw`, { again: false });

  return {
    home: "/",
    lists: "/lists",
    "own-list": `/lists/${own.id}`,
    "friend-list": `/lists/${theirs.id}`,
    new: "/new",
    gifts: "/gifting",
    pools: "/gifting?tab=together",
    pool: `/pools/${pool.id}`,
    events: "/events",
    "event-new": "/events/new",
    event: `/events/${party.id}`,
    santa: `/events/${santa.id}`,
    "santa-card": `/events/${santa.id}?view=card`,
    people: "/people",
    group: `/groups/${groupId}`,
    profile: "/profile",
  };
}
