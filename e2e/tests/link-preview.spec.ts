import { expect, test, type Page } from "@playwright/test";
import {
  button,
  dialog,
  expectNoSidewaysScroll,
  expectNoViolations,
  heading,
  newList,
  picture,
  signUp,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 60_000 });

const cup = {
  title: "Чашка ручної роботи",
  imageUrl: "https://img.example.test/cup.jpg",
  price: { minor: 65000, currency: "UAH" },
};

/** Stands in for the API, which would have to read a page outside this machine. */
async function pages(page: Page, answers: Record<string, object>) {
  const asked: string[] = [];
  await page.route("**/api/link-preview", async (route) => {
    const { url } = route.request().postDataJSON() as { url: string };
    asked.push(url);
    const body = answers[url];
    await route.fulfill(
      body
        ? { json: body }
        : {
            status: 422,
            json: { code: "PREVIEW_UNAVAILABLE", message: "This page cannot be read" },
          },
    );
  });
  return asked;
}

async function openForm(page: Page) {
  await page.goto("/");
  await signUp(page, "Оля");
  await newList(page, "Мої бажання");
  await button(page, "Додати бажання").click();
}

/** The one field of the first step. */
const link = (page: Page) => page.getByLabel("Посилання з магазину");
const kept = (page: Page) => page.getByLabel("Посилання на товар");

/** As if copied in the shop. */
async function paste(page: Page, text: string) {
  await link(page).evaluate((field: HTMLInputElement, value) => {
    field.focus();
    field.select();
    field.dispatchEvent(new ClipboardEvent("paste", { bubbles: true }));
    document.execCommand("insertText", false, value);
  }, text);
}

test("a pasted link fills in the wish, and everything can still be changed (US7.1)", async ({
  page,
}) => {
  await openForm(page);
  const asked = await pages(page, { "https://shop.example.test/cup": cup });
  await expectNoViolations(page);
  await picture(page, "item-link");
  await link(page).fill("чашка");
  await button(page, "Заповнити з посилання").click();
  await expect(page.getByText("Це не схоже на адресу сторінки.")).toBeVisible();
  await paste(page, "shop.example.test/cup");
  await expect(heading(page, "Перевір і додай", 2)).toBeVisible();
  await expect(kept(page)).toHaveValue("shop.example.test/cup");
  await expect(page.getByText("Заповнено з посилання.", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Назва")).toHaveValue("Чашка ручної роботи");
  await expect(page.getByLabel("Посилання на фото")).toHaveValue(cup.imageUrl);
  await expect(page.getByLabel("Ціна")).toHaveValue("650");
  expect(asked).toEqual(["https://shop.example.test/cup"]);
  await expectNoViolations(page);
  await picture(page, "item-from-link");

  await page.getByLabel("Назва").fill("Синя чашка");
  // the same page again changes nothing that was typed since
  await button(page, "Заповнити з посилання").click();
  await expect.poll(() => asked.length).toBe(2);
  await expect(page.getByLabel("Назва")).toHaveValue("Синя чашка");
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
  await button(page, /^Синя чашка/).click();
  await expect(dialog(page)).toContainText("650");
  await expect(dialog(page).getByRole("link", { name: /shop\.example\.test/ })).toBeVisible();
});

test("a page that cannot be read leaves the form to be filled by hand (US7.2)", async ({
  page,
}) => {
  await openForm(page);
  // the real API: this address is refused before anything is sent to it
  await link(page).fill("http://127.0.0.1/cup");
  await button(page, "Заповнити з посилання").click();
  await expect(heading(page, "Додай вручну", 2)).toBeVisible();
  await expect(page.getByText("Не вдалося прочитати сторінку. Заповни вручну.")).toBeVisible();
  await expect(kept(page)).toHaveValue("http://127.0.0.1/cup");
  await expect(dialog(page)).toContainText("Фото з’явиться за посиланням");
  await expectNoViolations(page);
  await picture(page, "item-link-failed");
  await page.getByLabel("Назва").fill("Чашка");
  await button(page, "Додати в список").click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button(page, /^Чашка/)).toBeVisible();
});

test("on a wide screen the photo stands beside the fields, and the window fits it (#20)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openForm(page);
  const width = async () => Math.round((await dialog(page).boundingBox())?.width ?? 0);
  await expect.poll(width).toBe(500);
  await pages(page, { "https://shop.example.test/cup": { ...cup, imageUrl: null } });
  await paste(page, "https://shop.example.test/cup");
  await expect(page.getByLabel("Назва")).toHaveValue(cup.title);
  await expect.poll(width).toBe(800);
  const photo = await page.getByText("Фото з’явиться за посиланням").boundingBox();
  const name = await page.getByLabel("Назва").boundingBox();
  expect((photo?.x ?? 0) + (photo?.width ?? 0)).toBeLessThan(name?.x ?? 0);
  await expectNoSidewaysScroll(page);
  await expectNoViolations(page);
  await picture(page, "item-from-link-1280");
});
