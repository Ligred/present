import { expect, test, type Page } from "@playwright/test";
import {
  addWish,
  button,
  dialog,
  expectNoViolations,
  heading,
  openList,
  party,
  pickNames,
  picture,
} from "./people.js";

// so that a test, and not the service worker, answers instead of the API
test.use({
  locale: "uk-UA",
  storageState: { cookies: [], origins: [] },
  serviceWorkers: "block",
});
// three people sign up in each of these journeys
test.describe.configure({ timeout: 90_000 });

/** Opens the pool of a wish and leaves its address with whoever started it. */
async function startPool(organizer: Page, wish: RegExp, ...people: string[]) {
  await openList(organizer);
  await button(organizer, wish).click();
  await button(organizer, "Скинутися разом").click();
  await organizer.getByLabel("Скільки треба").fill("3000");
  await pickNames(organizer, "Кого кличемо", ...people);
  await button(organizer, "Почати збір").click();
  await expect(organizer).toHaveURL(/\/pools\/[\da-f-]+$/);
  return organizer.url();
}

test("someone was faster: no pool starts, and the wish shows as taken (FR-024)", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Камера");
  await openList(first);
  await button(first, /Камера/).click();
  await button(first, "Скинутися разом").click();
  await first.getByLabel("Скільки треба").fill("3000");
  await pickNames(first, "Кого кличемо", "Ірина");

  await openList(second);
  await button(second, /Камера/).click();
  await button(second, "Подарую це").click();
  await expect(dialog(second)).toContainText("Ти це даруєш.");

  await button(first, "Почати збір").click();
  await expect(dialog(first).getByRole("alert")).toHaveText(
    "Щойно це взяв хтось інший. Обери інший подарунок.",
  );
  await expect(button(first, "Почати збір")).toHaveCount(0);
  await first.goto("/gifting?tab=together");
  await expect(heading(first, "Спільних подарунків ще немає", 2)).toBeVisible();
});

test("a pledge that fails can be sent again; one to a cancelled pool cannot (US5.2, US5.3)", async ({
  page,
  browser,
}) => {
  const { first, second } = await party(page, browser);
  await addWish(page, "Камера");
  const address = await startPool(first, /Камера/, "Ірина");
  await second.goto(address);
  await button(second, "Внести свою частку").click();
  await second.getByLabel("Або інша сума, ₴").fill("750");

  const pledges = /\/api\/pools\/[^/]+\/pledge$/;
  await second.route(pledges, (route) =>
    route.fulfill({ status: 500, json: { statusCode: 500, message: "Internal server error" } }),
  );
  await button(second, /^Додати 750/).click();
  await expect(dialog(second).getByRole("alert")).toHaveText("Щось пішло не так. Спробуй ще раз.");
  await expect(second.getByLabel("Або інша сума, ₴")).toHaveValue("750");
  await second.unroute(pledges);
  await button(second, /^Додати 750/).click();
  await expect(dialog(second)).toHaveCount(0);
  await expect(second.getByRole("meter", { name: "Зібрано" })).toHaveAttribute(
    "aria-valuenow",
    "75000",
  );

  // the owner takes the wish off the list: the pool goes on without it (FR-022)
  await button(page, /Камера/).click();
  await button(page, "Видалити").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Видалити" }).click();
  await expect(button(page, /Камера/)).toHaveCount(0);
  await second.reload();
  await expect(heading(second, "Камера")).toBeVisible();
  await expect(second.getByRole("link", { name: "Відкрити список" })).toHaveCount(0);
  await expectNoViolations(second);
  await picture(second, "pool-wish-removed");

  await button(second, "Змінити мій внесок").click();
  await second.getByLabel("Або інша сума, ₴").fill("800");
  await first.reload();
  await button(first, "Дії зі збором").click();
  await button(first, "Скасувати збір").click();
  await first
    .getByRole("alertdialog")
    .getByRole("button", { name: "Скасувати збір", exact: true })
    .click();
  await expect(first.getByText("Збір скасовано.")).toBeVisible();
  await button(second, /^Зберегти 800/).click();
  await expect(second.getByText("Збір скасовано.")).toBeVisible();
  await expect(button(second, "Змінити мій внесок")).toHaveCount(0);
});

test("a long name fits a narrow phone, in English too, and passes on when its organizer is removed (FR-008)", async ({
  page,
  browser,
}) => {
  const title = `${"Найдовша".repeat(14)} кінець`;
  const { first, second } = await party(page, browser);
  await addWish(page, title);
  const address = await startPool(first, /Найдовша/, "Ірина");

  await second.addInitScript(() => localStorage.setItem("present.lang", "en"));
  await second.setViewportSize({ width: 360, height: 740 });
  const fits = () =>
    second.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    );
  await second.goto(address);
  await expect(heading(second, title)).toBeVisible();
  await expect(second.getByText(/Organizer: Андрій/)).toBeVisible();
  await expect(second.getByRole("meter", { name: "Pledged" })).toHaveAttribute(
    "aria-valuemax",
    "300000",
  );
  expect(await fits()).toBe(true);
  await button(second, "Add my share").click();
  await second.getByLabel("Or another amount, ₴").fill("0");
  await button(second, "Add").click();
  await expect(second.getByText("Write the amount as a number above zero.")).toBeVisible();
  await second.getByLabel("Or another amount, ₴").fill("1250.50");
  await button(second, "Add ₴1,250.50").click();
  await expect(second.getByText("Your pledge is counted.", { exact: false })).toBeVisible();
  await expectNoViolations(second);
  await picture(second, "pool-long-english");
  await second.goto("/gifting?tab=together");
  await expect(second.getByRole("link", { name: /your pledge: ₴1,250\.50/ })).toBeVisible();
  expect(await fits()).toBe(true);

  // the owner of the group, whom the present is for, removes the organizer and learns nothing
  await page.goto("/people");
  await page.getByRole("link", { name: /Сім’я \d+ люд/ }).click();
  await button(page, "Дії: Андрій").click();
  await button(page, "Прибрати з групи").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Прибрати з групи" }).click();
  await expect(button(page, "Дії: Андрій")).toHaveCount(0);
  await second.goto(address);
  await expect(second.getByText(/you organize it/)).toBeVisible();
  await expect(second.getByText("Out of the pool")).toBeVisible();
  await expect(button(second, "Mark as bought")).toBeVisible();
  await first.goto(address);
  await expect(heading(first, "Тут нічого немає")).toBeVisible();
});
