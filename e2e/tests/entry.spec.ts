import { expect, test, type Page } from "@playwright/test";
import { emailCode, expectRefusedField, newEmail } from "./account.js";
import { homeTitle } from "./home-title.js";
import {
  button,
  dialog,
  expectNoSidewaysScroll,
  expectNoViolations,
  expectTold,
  heading,
  picture,
  signUp,
  visitor,
} from "./people.js";

// #21: every step of the way in, and what each of them refuses, in both languages.

test.use({ storageState: { cookies: [], origins: [] } });

const languages = [
  {
    locale: "uk-UA",
    lang: "uk",
    back: "Назад",
    welcome: "Вішлісти, які не псують сюрприз",
    pitch: "Бажання, спільні подарунки й Secret Santa для своїх.",
    withEmail: "Увійти з поштою",
    create: "Створити акаунт",
    email: "Пошта",
    password: "Пароль",
    signIn: ["З поверненням", "Увійди з поштою.", "Увійти"],
    fromList: "Увійди, і ми повернемо тебе до списку.",
    fromInvite: "Увійди, і ми повернемо тебе до запрошення.",
    wrongPassword: "Пошта або пароль не підходять",
    forgotten: "Не пам’ятаю пароль",
    forgot: ["Новий пароль", "Напиши пошту, і ми надішлемо код.", "Надіслати код"],
    reset: ["Придумай пароль", "Введи код із листа й новий пароль.", "Зберегти й увійти"],
    newPassword: "Новий пароль",
    hint: "Щонайменше 8 символів",
    register: ["Новий акаунт", "Отримати код"],
    yourName: "Як тебе звати",
    code: "Код",
    confirm: ["Перевір пошту", "Підтвердити"],
    sentTo: (email: string) => `Надіслали 6 цифр на ${email}.`,
    wrongCode: "Код не підійшов або застарів. Надішли новий.",
    newCode: "Надіслати новий код",
    sendAgain: "Надіслати ще раз",
    sent: "Новий код надіслано",
    invited: "Оля кличе до групи «Сім’я»",
    invitedBySomeone: "Тебе кличуть до групи «Сім’я»",
    why: "Приєднайся, щоб бачити бажання своїх і не дарувати двічі.",
    enter: "Увійти або зареєструватись",
    asGuest: "Зайти як гість",
    guestName: "Як тебе звати?",
    guestHint: "Це побачать учасники групи «Сім’я».",
    guestNotice: "Доступ житиме тільки в цьому браузері. Акаунт можна створити пізніше.",
    account: (email: string) => `Твій акаунт: ${email}`,
    join: "Приєднатися",
    toHome: "На головну",
    already: "Ти вже в групі «Сім’я»",
    noNeed: "Приєднуватися ще раз не треба.",
    open: "Відкрити групу",
    dead: "Запрошення вже не діє",
    askAgain: "Посилання прострочене або скасоване. Попроси нове в того, хто кликав.",
  },
  {
    locale: "en-US",
    lang: "en",
    back: "Back",
    welcome: "Wishlists that keep the surprise",
    pitch: "Wishes, group gifts and Secret Santa for your people.",
    withEmail: "Sign in with email",
    create: "Create account",
    email: "Email",
    password: "Password",
    signIn: ["Welcome back", "Sign in with email.", "Sign in"],
    fromList: "Sign in and we bring you back to the list.",
    fromInvite: "Sign in and we bring you back to the invitation.",
    wrongPassword: "The email and password do not match",
    forgotten: "Forgot password",
    forgot: ["New password", "Write your email and we send a code.", "Send a code"],
    reset: [
      "Choose a password",
      "Enter the code from the email and a new password.",
      "Save and sign in",
    ],
    newPassword: "New password",
    hint: "At least 8 characters",
    register: ["New account", "Get a code"],
    yourName: "Your name",
    code: "Code",
    confirm: ["Check your email", "Confirm"],
    sentTo: (email: string) => `We sent 6 digits to ${email}.`,
    wrongCode: "The code is wrong or has expired. Send a new one.",
    newCode: "Send a new code",
    sendAgain: "Send again",
    sent: "A new code is on its way",
    invited: "Оля invites you to “Сім’я”",
    invitedBySomeone: "You are invited to “Сім’я”",
    why: "Join to see your people’s wishes and never give twice.",
    enter: "Sign in or register",
    asGuest: "Enter as a guest",
    guestName: "What is your name?",
    guestHint: "People in “Сім’я” will see it.",
    guestNotice: "Your access lives only in this browser. You can create an account later.",
    account: (email: string) => `Your account: ${email}`,
    join: "Join",
    toHome: "Go home",
    already: "You are already in “Сім’я”",
    noNeed: "There is no need to join again.",
    open: "Open the group",
    dead: "This invitation no longer works",
    askAgain: "The link has expired or was revoked. Ask whoever invited you for a new one.",
  },
] as const;

type Words = (typeof languages)[number];

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

/** A new step: the keyboard and a screen reader start at its title. */
async function expectStep(page: Page, title: string, text?: string) {
  await expect(heading(page, title)).toBeFocused();
  if (text) await expect(page.getByText(text, { exact: true })).toBeVisible();
  await expect(page.getByText("Google")).toHaveCount(0);
}

async function look(page: Page, name: string) {
  await expectNoSidewaysScroll(page);
  await expectNoViolations(page);
  await picture(page, name);
}

/** From a screen with the button for a new account up to the code. */
async function register(page: Page, words: Words, email: string) {
  await button(page, words.create).click();
  await expectStep(page, words.register[0]);
  await field(page, words.yourName).fill("Андрій");
  await field(page, words.email).fill(email);
  await field(page, words.password).fill("a-password-123");
  await button(page, words.register[1]).click();
  await expectStep(page, words.confirm[0], words.sentTo(email));
}

for (const words of languages) {
  const { lang } = words;

  test.describe(lang, () => {
    test.use({ locale: words.locale });

    test("signing in, and a new password by a code", async ({ page }) => {
      await page.goto("/welcome");
      await expectStep(page, words.welcome, words.pitch);
      await look(page, `entry-welcome-${lang}`);

      const [title, text, submit] = words.signIn;
      await button(page, words.withEmail).click();
      await expectStep(page, title, text);
      await button(page, words.back).click();
      await expectStep(page, words.welcome);

      await button(page, words.withEmail).click();
      await field(page, words.email).fill(newEmail());
      await field(page, words.password).fill("not-the-password");
      await button(page, submit).click();
      await expectRefusedField(field(page, words.password), words.wrongPassword);
      await look(page, `entry-sign-in-refused-${lang}`);
      await field(page, words.password).fill("another");
      await expect(page.getByText(words.wrongPassword)).toHaveCount(0);

      await button(page, words.forgotten).click();
      await expectStep(page, words.forgot[0], words.forgot[1]);
      await button(page, words.forgot[2]).click();
      await expectStep(page, words.reset[0], words.reset[1]);
      await expect(field(page, words.newPassword)).toHaveAccessibleDescription(words.hint);
      await field(page, words.code).fill("000000");
      await field(page, words.newPassword).fill("third-password-3");
      await button(page, words.reset[2]).click();
      await expectRefusedField(field(page, words.code), words.wrongCode);
      await expect(button(page, words.reset[2])).toHaveCount(0);

      await button(page, words.newCode).click();
      await expectTold(page, words.sent);
      await expect(field(page, words.code)).toBeFocused();
      await expect(field(page, words.code)).toHaveValue("");
      await expect(button(page, words.reset[2])).toBeVisible();
      await button(page, words.back).click();
      await expectStep(page, title);
    });

    test("a new account, with a reload and a wrong code on the way", async ({ page }) => {
      const email = newEmail();
      await page.goto("/welcome");
      await button(page, words.create).click();
      await expectStep(page, words.register[0]);
      await expect(field(page, words.password)).toHaveAccessibleDescription(words.hint);
      await look(page, `entry-register-${lang}`);
      await button(page, words.back).click();
      await register(page, words, email);

      await page.reload();
      await expectStep(page, words.confirm[0], words.sentTo(email));
      await field(page, words.password).fill("a-password-123");
      await field(page, words.code).fill("000000");
      await button(page, words.confirm[1]).click();
      await expectRefusedField(field(page, words.code), words.wrongCode);
      await expect(button(page, words.confirm[1])).toHaveCount(0);
      await expect(button(page, words.sendAgain)).toHaveCount(0);
      await look(page, `entry-code-refused-${lang}`);

      // the auth server sends at most one email a second to an address
      await page.waitForTimeout(1100);
      const asked = Date.now();
      await button(page, words.newCode).click();
      await expectTold(page, words.sent);
      await expect(button(page, words.sendAgain)).toBeVisible();
      await field(page, words.code).fill(await emailCode(email, asked));
      await button(page, words.confirm[1]).click();
      await expect(page.getByRole("heading", { level: 1, name: homeTitle[lang] })).toBeVisible();
    });

    test("a word about the whole form stands above its button", async ({ page }) => {
      await page.route("**/auth/v1/token**", (route) =>
        route.fulfill({
          status: 429,
          headers: { "access-control-allow-origin": "*" },
          json: { error_code: "over_request_rate_limit", msg: "Too many" },
        }),
      );
      await page.goto("/welcome");
      await button(page, words.withEmail).click();
      await field(page, words.email).fill(newEmail());
      await field(page, words.password).fill("a-password-123");
      const submit = button(page, words.signIn[2]);
      await submit.click();
      const alert = page.getByRole("alert");
      await expect(alert).toBeVisible();
      await expect(field(page, words.password)).not.toHaveAttribute("aria-invalid");
      const [above, below] = [await alert.boundingBox(), await submit.boundingBox()];
      expect(above?.y).toBeLessThan(below?.y ?? 0);
    });

    test("signing in from a list leads back to it", async ({ page }) => {
      await page.route("**/api/shared", (route) =>
        route.fulfill({
          json: {
            role: "visitor",
            id: "00000000-0000-4000-8000-000000000001",
            title: "Мої бажання",
            description: null,
            items: [],
            owner: { displayName: "Оля", avatarUrl: null },
          },
        }),
      );
      await page.goto("/shared#a-list");
      await button(page, words.signIn[2]).click();
      await expectStep(page, words.signIn[0], words.fromList);
      await button(page, words.back).click();
      await expect(page.getByRole("heading", { level: 2, name: "Мої бажання" })).toBeVisible();
    });

    test("an invitation, for a visitor, an account and a member", async ({ browser }) => {
      test.slow();
      const owner = await visitor(browser);
      await owner.goto("/");
      await signUp(owner, "Оля");
      await owner.goto("/people");
      await button(owner, "Нова група").click();
      await owner.getByLabel("Назва").fill("Сім’я");
      await owner.getByRole("radio", { name: "Дім" }).check();
      await dialog(owner).getByRole("button", { name: "Створити групу" }).click();
      await button(owner, "Запросити").click();
      await button(owner, "Створити посилання").click();
      const link = await owner.getByLabel("Посилання", { exact: true }).inputValue();

      const friend = await visitor(browser, words.locale);
      await friend.goto(link);
      await expectStep(friend, words.invited, words.why);
      await look(friend, `invite-${lang}`);
      await button(friend, words.asGuest).click();
      await expectStep(friend, words.guestName, words.guestHint);
      await expect(friend.getByText(words.guestNotice)).toBeVisible();
      await look(friend, `invite-guest-${lang}`);
      await button(friend, words.back).click();
      await expectStep(friend, words.invited);

      await button(friend, words.enter).click();
      await expectStep(friend, words.signIn[0], words.fromInvite);
      await button(friend, words.back).click();
      await expectStep(friend, words.invited);
      await button(friend, words.enter).click();
      const email = newEmail();
      await register(friend, words, email);
      await field(friend, words.code).fill(await emailCode(email));
      await button(friend, words.confirm[1]).click();

      await expectStep(friend, words.invited, words.account(email));
      await expect(friend).toHaveURL(link);
      await expect(friend.getByRole("link", { name: words.toHome })).toBeVisible();
      await look(friend, `invite-account-${lang}`);
      await button(friend, words.join).click();
      await expect(heading(friend, "🏡 Сім’я")).toBeVisible();

      await friend.goto(link);
      await expectStep(friend, words.already, words.noNeed);
      await expect(button(friend, words.join)).toHaveCount(0);
      await look(friend, `invite-member-${lang}`);
      await friend.getByRole("link", { name: words.open }).click();
      await expect(heading(friend, "🏡 Сім’я")).toBeVisible();
    });

    test("an invitation whose inviter is gone, and a dead one", async ({ page }) => {
      await page.route("**/api/invites/preview", (route) =>
        route.fulfill({ json: { groupName: "Сім’я", inviter: null } }),
      );
      await page.goto("/invite#inviter-is-gone");
      await expectStep(page, words.invitedBySomeone, words.why);

      await page.unroute("**/api/invites/preview");
      await page.reload();
      await expect(heading(page, words.dead)).toBeVisible();
      await expect(page.getByText(words.askAgain)).toBeVisible();
      await look(page, `invite-dead-${lang}`);
      await page.getByRole("link", { name: words.toHome }).click();
      await expectStep(page, words.welcome);
    });
  });
}
