import { expect, test, type Page } from "@playwright/test";
import {
  addWish,
  button,
  dialog,
  editProfile,
  heading,
  newList,
  openList,
  party,
  signUp,
} from "./people.js";

// What moves, and that nothing does for who asked for that (#15). Everywhere else the browser asks
// for no motion.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

const tab = (page: Page, name: string) =>
  page.getByRole("navigation").getByRole("link", { name, exact: true });

/** Writes down every animation of the app that begins on a page from now on. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const begun: string[] = [];
    Object.assign(window, { begun });
    document.addEventListener("animationstart", (event) => begun.push(event.animationName));
  });
  return (name?: string) =>
    page.evaluate(
      (which) =>
        (window as unknown as { begun: string[] }).begun.filter((each) => !which || each === which)
          .length,
      name,
    );
}

/** The screens are read again when the person comes back to the app. */
async function readAgain(page: Page, path: string) {
  const answer = page.waitForResponse((response) => response.url().endsWith(path));
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await answer;
}

async function walk(page: Page) {
  await tab(page, "Списки").click();
  await expect(heading(page, "Мої списки")).toBeVisible();
  await page.getByRole("link", { name: /Мої бажання/ }).click();
  await expect(heading(page, "Мої бажання")).toBeVisible();
  await page.getByRole("link", { name: "Назад" }).click();
  await expect(page.getByRole("link", { name: /Мої бажання/ })).toBeVisible();
}

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("a screen comes in the way that leads to it, and its rows rise once", async ({ page }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await newList(page, "Мої бажання");
    await addWish(page, "Плед");
    await tab(page, "Головна").click();
    await expect(heading(page, "Привіт, Оля")).toBeVisible();

    const begun = await watch(page);
    await walk(page);
    for (const name of ["appear", "hop", "deeper", "back"]) {
      await expect.poll(() => begun(name), name).toBe(1);
    }
    // one list, one wish, and the list again
    await expect.poll(() => begun("rise")).toBe(3);
    await readAgain(page, "/api/wishlists");
    await page.waitForTimeout(500);
    expect(await begun("rise")).toBe(3);
  });

  test("a field shakes once when it gets an error", async ({ page }) => {
    await page.goto("/");
    await signUp(page, "Оля");
    await editProfile(page);
    const begun = await watch(page);
    await page.getByLabel("Посилання на фото").fill("http://photo.example.test/me.png");
    await button(page, "Зберегти").click();
    await expect.poll(() => begun("shake")).toBe(1);
  });

  test("a taken gift is celebrated once, and only by who took it", async ({ page, browser }) => {
    const { first } = await party(page, browser);
    await addWish(page, "Плед");
    await openList(first);
    const [giver, owner] = [await watch(first), await watch(page)];
    await button(first, /Плед/).click();
    await button(first, "Подарую це").click();
    await expect(dialog(first)).toContainText("Записано. Це лишиться сюрпризом");
    await expect.poll(() => giver("confetti")).toBe(18);
    await expect(first.locator("[data-confetti]")).toHaveCount(0);
    await readAgain(first, "/api/me");
    await readAgain(page, "/api/me");
    expect([await giver("confetti"), await owner("confetti")]).toEqual([18, 0]);
  });
});

test("nothing moves for who asked for no motion", async ({ page }) => {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await tab(page, "Головна").click();
  await expect(heading(page, "Привіт, Оля")).toBeVisible();
  const begun = await watch(page);
  await walk(page);
  await page.waitForTimeout(300);
  expect(await begun()).toBe(0);
});
