import { expect, test } from "@playwright/test";
import { befriend, button, editProfile, expectTold, signUp, visitor } from "./people.js";

// T065, by the tester: what only a browser shows.

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

test("back from a group just joined is not the used invite, and the owner takes back any link", async ({
  page: owner,
  browser,
}) => {
  await owner.goto("/");
  await signUp(owner, "Оля");
  const friend = await visitor(browser);
  await befriend(owner, friend, "Андрій");

  await button(friend, "Запросити").click();
  await friend.getByRole("switch", { name: "Тільки для однієї людини" }).check();
  await button(friend, "Створити посилання").click();
  await expect(button(friend, "Відкликати")).toHaveCount(1);
  await button(friend, "Закрити").click();
  await friend.getByRole("link", { name: "Назад" }).click();
  await expect(friend).toHaveURL("/people");

  // their own link and the one of the member
  await owner.reload();
  await button(owner, "Запросити").click();
  await expect(button(owner, "Відкликати")).toHaveCount(2);
});

test("a photo that does not load leaves the letter, and can be taken away", async ({ page }) => {
  const photo = "https://photo.example.test/gone.png";
  await page.route(photo, (route) => route.fulfill({ status: 404 }));
  await page.goto("/");
  await signUp(page, "Оля");
  await editProfile(page);
  await page.getByLabel("Посилання на фото").fill("photo.example.test/gone.png");
  const asked = page.waitForRequest(photo);
  await button(page, "Зберегти").click();
  // the form tries the picture before it is saved, so the request alone proves nothing
  await expectTold(page, "Збережено");
  await asked;
  await expect(page.locator("main img")).toHaveCount(0);
  await editProfile(page);
  await expect(page.getByLabel("Посилання на фото")).toHaveValue(photo);
  await expect(page.getByText("Фото за цим посиланням не відкривається.")).toBeVisible();
  await page.getByLabel("Посилання на фото").fill("");
  await button(page, "Зберегти").click();
  await expectTold(page, "Збережено");
  await editProfile(page);
  await expect(page.getByLabel("Посилання на фото")).toHaveValue("");
});
