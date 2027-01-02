import { expect, test } from "@playwright/test";
import { confirm, emailCode, newEmail, register, signIn } from "./account.js";
import {
  addWish,
  befriend,
  birthday,
  button,
  dialog,
  editProfile,
  expectNoViolations,
  expectTold,
  heading,
  newList,
  openList,
  openSetting,
  picture,
  setPreference,
  signUp,
  visitor,
} from "./people.js";

test.use({ locale: "uk-UA", storageState: { cookies: [], origins: [] } });
test.describe.configure({ timeout: 90_000 });

const photo = "https://photo.example.test/olya.png";

test("name, birthday, theme and language are kept, and others see the new name", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");

  await editProfile(page);
  await page.getByLabel("Ім’я", { exact: true }).fill("Ольга");
  // half a date, or one that no year has, is not lost without a word
  await birthday(page, "День").selectOption("31");
  await button(page, "Зберегти").click();
  await expect(page.getByRole("alert")).toHaveText("Обери і день, і місяць.");
  await birthday(page, "Місяць").selectOption({ label: "лютий" });
  await button(page, "Зберегти").click();
  await expect(page.getByRole("alert")).toHaveText("Такої дати немає.");
  await expectNoViolations(page);
  await birthday(page, "День").selectOption("3");
  await birthday(page, "Місяць").selectOption({ label: "січень" });
  await page.getByLabel("Посилання на фото").fill("http://photo.example.test/me.png");
  await button(page, "Зберегти").click();
  await expect(
    page.getByText("Потрібне посилання на фото, яке починається з https."),
  ).toBeVisible();
  await page.getByLabel("Посилання на фото").fill(photo);
  await button(page, "Зберегти").click();
  await expectTold(page, "Збережено");
  await setPreference(page, "Тема", "Темна");
  await expectNoViolations(page);
  await picture(page, "settings-dark");
  await setPreference(page, "Мова", "English");
  await expect(heading(page, "Profile")).toBeVisible();

  await page.reload();
  await expect(button(page, /^Theme/)).toContainText("Dark");
  await openSetting(page, "Name and photo");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Ольга");
  await expect(page.getByRole("combobox", { name: "Day" })).toHaveValue("3");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await friend
    .context()
    .route(photo, (route) => route.fulfill({ path: "apps/web/public/icons/icon-192.png" }));
  await friend.goto("/people");
  const row = friend.getByRole("link", { name: /Ольга.*3 січня/ });
  // the same face stands on the card of their group too
  await expect(row.locator(`img[src="${photo}"]`)).toBeVisible();
});

test("the chosen language follows the account to another browser", async ({ page, browser }) => {
  const email = newEmail();
  await page.goto("/");
  await register(page, email, "a-password-123", "Оля");
  await confirm(page, await emailCode(email));
  await expect(page.getByLabel("Код", { exact: true })).toHaveCount(0);
  await page.goto("/profile");
  const saved = page.waitForResponse((response) => response.request().method() === "PATCH");
  await setPreference(page, "Мова", "English");
  expect((await saved).ok()).toBe(true);

  const phone = await visitor(browser);
  await phone.goto("/profile");
  await signIn(phone, email, "a-password-123");
  await expect(heading(phone, "Profile")).toBeVisible();
  await expect(button(phone, /^Language/)).toContainText("English");
  await expect(phone.locator("html")).toHaveAttribute("lang", "en");
});

test("a deleted account takes its lists with it, and does not sign in again (FR-012)", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  await signUp(page, "Оля");
  const friend = await visitor(browser);
  await befriend(page, friend, "Андрій");
  await newList(page, "Мої бажання");
  await addWish(page, "Чашка");
  await openList(friend);
  await button(friend, /Чашка/).click();
  await button(friend, "Подарую це").click();
  await button(friend, "Позначити купленим").click();
  await expect(button(friend, "Скасувати позначку «куплено»")).toBeVisible();

  await page.goto("/profile");
  await button(page, "Видалити акаунт").click();
  await expect(dialog(page)).toContainText("події, які ти організуєш, скасуються");
  const final = button(page, "Видалити назавжди");
  await page.getByLabel("Напиши «видалити», щоб підтвердити").fill("видали");
  await expect(final).toBeDisabled();
  await page.getByLabel("Напиши «видалити», щоб підтвердити").fill("Видалити");
  await expectNoViolations(page);
  await picture(page, "settings-delete");
  await final.click();
  await expect(button(page, "Увійти з поштою")).toBeVisible();
  await page.goto("/lists");
  await expect(button(page, "Увійти з поштою")).toBeVisible();

  // the group passed on, and the bought gift stays among what is over, with its title only
  await friend.goto("/people");
  await expect(friend.getByRole("link", { name: /Сім’я/ })).toBeVisible();
  await expect(friend.getByRole("link", { name: /Оля/ })).toHaveCount(0);
  await friend.goto("/gifting?tab=past");
  await expect(button(friend, /Чашка.*більше не в списку.*куплено/)).toBeVisible();
  await expect(friend.getByText(/Оля/)).toHaveCount(0);
  await expectNoViolations(friend);
  await picture(friend, "gifts-past");
  await friend.goto("/gifting");
  await expect(heading(friend, "Поки нічого не взято", 2)).toBeVisible();
});
