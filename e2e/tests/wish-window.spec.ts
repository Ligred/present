import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  addWish,
  bothThemes,
  button,
  call,
  closeSheet,
  dialog,
  expectNoSidewaysScroll,
  heading,
  newList,
  pullDown,
  signUp,
  visitor,
} from "./people.js";

// #19: a wish of someone else, and the list it is on.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
// four people sign up, and every state is looked at in both themes
test.describe.configure({ timeout: 240_000 });

const photo = "https://photo.example.test/wish.png";
const picture = "apps/web/public/icons/icon-512.png";
const long = "Бездротові навушники Sony WH-1000XM4 з кейсом";

interface Wish {
  priority?: number;
  note?: string;
  quantity?: number;
  imageUrl?: string;
  /** Who gives it already, and how. */
  by?: "viewer" | "other";
  status?: "bought";
  showName?: true;
}

/** Every wish, in the order of the list, and what has become of it. */
const wishes: Record<string, Wish> = {
  [long]: { priority: 1, note: "Чорні. Щоб не чути нікого в поїзді.", imageUrl: photo },
  Чашка: { quantity: 2, imageUrl: photo },
  Кавоварка: { imageUrl: photo, by: "viewer" },
  Книжка: { imageUrl: photo, by: "viewer", status: "bought" },
  Плед: { imageUrl: photo, by: "other" },
  Свічка: { imageUrl: photo, by: "other", showName: true },
  Камера: { imageUrl: photo },
  Гра: { imageUrl: photo },
  Сертифікат: {},
};

/** A list that a group can read, as one of its members sees it, with others who give as well. */
async function furnish(owner: Page, browser: Browser) {
  const [viewer, other, third] = [
    await visitor(browser),
    await visitor(browser),
    await visitor(browser),
  ];
  const people = { Оля: owner, Андрій: viewer, Ірина: other, Богдан: third };
  for (const [name, person] of Object.entries(people)) {
    await person.goto("/");
    await signUp(person, name);
  }
  const soon = new Date(Date.now() + 12 * 86_400_000);
  const birthday = { day: soon.getUTCDate(), month: soon.getUTCMonth() + 1 };
  await call(owner, "PATCH", "me", { birthday });
  const { id: thirdId } = await call(third, "PATCH", "me", { locale: "uk" });
  const { id: groupId } = await call(owner, "POST", "groups", { name: "Сім’я", emoji: "🏡" });
  const invite = await call(owner, "POST", `groups/${groupId}/invites`, {});
  for (const person of [viewer, other, third]) {
    await call(person, "POST", "invites/accept", { token: invite.token });
  }

  const audience = { visibility: "selected", people: [], groups: [groupId] };
  const list = await call(owner, "POST", "wishlists", { title: "Мої бажання", audience });
  const ids: Record<string, string> = {};
  for (const [title, { by, status, showName, ...wish }] of Object.entries(wishes)) {
    const facts = {
      title,
      url: "https://shop.example.test/thing",
      price: { minor: 1_299_900, currency: "UAH" },
      ...wish,
    };
    const item = await call(owner, "POST", `wishlists/${list.id}/items`, facts);
    ids[title] = item.id;
    const claim = { quantity: 1, showName: showName ?? false, status: status ?? "reserved" };
    if (by) await call({ viewer, other }[by], "PUT", `items/${item.id}/claim`, claim);
  }
  await call(other, "POST", "pools", {
    itemId: ids["Камера"],
    target: { minor: 1_299_900, currency: "UAH" },
    groupId,
    people: [thirdId],
  });

  await viewer.context().route(photo, (route) => route.fulfill({ path: picture }));
  await viewer.goto(`/lists/${list.id}`);
  await expect(heading(viewer, "Список: Оля")).toBeVisible();
  const takenByOther = (title: string) =>
    call(other, "PUT", `items/${ids[title]}/claim`, {
      quantity: 1,
      showName: false,
      status: "reserved",
    });
  return { viewer, takenByOther };
}

const tiles = (page: Page) => page.getByRole("main").getByRole("listitem").getByRole("button");
const boxOf = async (page: Page, index: number) => {
  const box = await tiles(page).nth(index).locator("span").first().boundingBox();
  if (!box) throw new Error("no photo");
  return box;
};

test("a wish of someone else in every state, on a phone and in a window (#19)", async ({
  page,
  browser,
}) => {
  const { viewer, takenByOther } = await furnish(page, browser);

  await test.step("the list says whose it is, who reads it and how each wish stands", async () => {
    await expect(viewer.getByText(/^\d+ \S+, через \d+/)).toBeVisible();
    await expect(
      viewer.getByText("Бачать: група «Сім’я». Оля не дізнається, хто що взяв."),
    ).toBeVisible();
    await expect(tiles(viewer)).toHaveText([
      /^Дуже хоче.*навушники/,
      /^Чашка/,
      /^Даруєш ти/,
      /^Куплено тобою/,
      /^Вже дарують/,
      /^Дарує Ірина/,
      /^Купують разом/,
      /^Гра/,
      /^Сертифікат/,
    ]);
    await bothThemes(viewer, "reader-list");
  });

  await test.step("tall and short photos take turns, and Tab goes in the order of the list", async () => {
    const at = (index: number) => boxOf(viewer, index);
    const [first, second, third, fourth] = [await at(0), await at(1), await at(2), await at(3)];
    expect([first, second, third, fourth].map(({ height }) => height)).toEqual([
      232, 200, 200, 232,
    ]);
    expect([third.x, fourth.x]).toEqual([first.x, second.x]);
    // the one under a short photo does not wait for its neighbor
    expect(third.y - fourth.y).toBeCloseTo(32, 1);

    await tiles(viewer).first().focus();
    for (const index of Object.keys(wishes).keys()) {
      await expect(tiles(viewer).nth(index)).toBeFocused();
      await viewer.keyboard.press("Tab");
    }
  });

  await test.step("the first button is in sight on a small phone", async () => {
    await viewer.setViewportSize({ width: 360, height: 640 });
    await button(viewer, new RegExp(long)).click();
    await expect(button(viewer, "Подарую це")).toBeInViewport({ ratio: 1 });
    await bothThemes(viewer, "wish-small-phone");
    await closeSheet(viewer);
    await viewer.setViewportSize({ width: 390, height: 844 });
  });

  const states: [string, string, RegExp][] = [
    ["free", long, /Подарую це.*Скинутися разом.*Показати моє ім’я/],
    ["one-of-many", "Чашка", /Візьму з 2 штук.*Подарую це/],
    ["mine", "Кавоварка", /Ти це даруєш\. Оля не бачить\..*Позначити купленим.*Не буду дарувати/],
    ["bought", "Книжка", /Куплено\. Оля не бачить\./],
    ["taken", "Плед", /Вже хтось дарує$/],
    ["taken-by-name", "Свічка", /Вже дарує Ірина$/],
    ["together", "Камера", /Цю річ купують разом\. Узяти окремо не можна\.$/],
    ["no-photo", "Сертифікат", /Подарую це/],
  ];
  const sizes = { phone: { width: 390, height: 844 }, window: { width: 1280, height: 800 } };
  for (const [size, viewport] of Object.entries(sizes)) {
    await viewer.setViewportSize(viewport);
    for (const [state, title, words] of states) {
      await test.step(`${state}, ${size}`, async () => {
        await button(viewer, new RegExp(title)).click();
        await expect(heading(viewer, title, 2)).toBeVisible();
        await expect(dialog(viewer)).toHaveText(words);
        await bothThemes(viewer, `wish-${state}-${size}`);
        if (size === "window") {
          expect(await dialog(viewer).boundingBox()).toMatchObject({ width: 880, height: 540 });
        }
        await closeSheet(viewer);
      });
    }
  }

  await test.step("the window stays as it is when the wish is taken and bought in it", async () => {
    await button(viewer, new RegExp(long)).click();
    const before = await dialog(viewer).boundingBox();
    await button(viewer, "Подарую це").click();
    await expect(button(viewer, "Позначити купленим")).toBeVisible();
    expect(await dialog(viewer).boundingBox()).toEqual(before);
    await button(viewer, "Позначити купленим").click();
    await expect(dialog(viewer)).toContainText("Куплено. Оля не бачить.");
    expect(await dialog(viewer).boundingBox()).toEqual(before);
    await closeSheet(viewer);
  });

  await test.step("someone was faster", async () => {
    await viewer.setViewportSize(sizes.phone);
    await button(viewer, /Гра/).click();
    await takenByOther("Гра");
    await button(viewer, "Подарую це").click();
    await expect(dialog(viewer).getByRole("alert")).toHaveText(
      "Щойно це взяв хтось інший. Обери інший подарунок.",
    );
    await bothThemes(viewer, "wish-too-late-phone");
    await button(viewer, "Повернутись до списку").click();
    await expect(dialog(viewer)).toHaveCount(0);
    await expect(button(viewer, /Вже дарують.*Гра/)).toBeFocused();
  });
});

test("one's own wish leads to the shop once, from a row, at every width (#19, #20)", async ({
  page,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const audience = { visibility: "connections" };
  const list = await call(page, "POST", "wishlists", { title: "Мої бажання", audience });
  await call(page, "POST", `wishlists/${list.id}/items`, { title: "Плед" });
  await call(page, "POST", `wishlists/${list.id}/items`, {
    title: long,
    url: "https://shop.example.test/thing",
    price: { minor: 1_299_900, currency: "UAH" },
    ...wishes[long],
  });
  await page.context().route(photo, (route) => route.fulfill({ path: picture }));
  await page.goto(`/lists/${list.id}`);

  for (const [width, height] of [
    [360, 640],
    [834, 1112],
    [1280, 800],
    [1600, 900],
  ] as const) {
    await test.step(String(width), async () => {
      await page.setViewportSize({ width, height });
      await button(page, new RegExp(long)).click();
      const shop = dialog(page).getByRole("link");
      await expect(shop).toHaveCount(1);
      await expect(shop).toHaveAccessibleName(/^Відкрити в магазині\s*shop\.example\.test$/);
      await button(page, "Закрити").focus();
      const rows = ["Редагувати", "Перенести вгору", "Видалити"].map((name) => button(page, name));
      for (const next of rows.toSpliced(1, 0, shop)) {
        await page.keyboard.press("Tab");
        await expect(next).toBeFocused();
        await expect(next).toBeInViewport({ ratio: 0.9 });
      }
      await expectNoSidewaysScroll(page);
      await bothThemes(page, `own-wish-${width}`);
      await closeSheet(page);
    });
  }
});

test.describe("with the motion of a sheet", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("a wish is put away by a pull at its photo", async ({ page }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await newList(page, "Мої бажання");
    await addWish(page, "Плед");
    await button(page, /Плед/).click();
    // the name on the placeholder, before the title
    await pullDown(page, dialog(page).getByText("Плед", { exact: true }).first());
    await expect(dialog(page)).toHaveCount(0);
    await expect(button(page, /Плед/)).toBeFocused();
  });
});
