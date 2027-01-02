import type { Me } from "@present/contracts";
import i18next from "i18next";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { KeepAccess } from "../src/features/account/keep-access.js";
import { forgetUpgrade, keepShown, useUpgrade } from "../src/features/account/use-upgrade.js";
import { ProfileScreen } from "../src/features/profile/profile-screen.js";
import type { Sheet } from "../src/features/ui/sheet.js";
import { uk } from "../src/i18n/uk.js";

// T065, US8.5-8.7: a guest saves their access. The hook is the real one, run by a React of a few
// lines; the answers of the sign-in server are the ones that the local one gives.

const react = vi.hoisted(() => ({ states: [] as unknown[], next: 0 }));
const auth = vi.hoisted(() => ({
  updateUser: vi.fn(),
  verifyOtp: vi.fn(),
  signInWithPassword: vi.fn(),
  refreshSession: vi.fn(),
}));
const client = vi.hoisted(() => ({ invalidateQueries: vi.fn(), resetQueries: vi.fn() }));
const account = vi.hoisted(() => ({ me: undefined as unknown, googleFault: "" }));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = react.next++;
    if (index === react.states.length) {
      react.states.push(typeof initial === "function" ? initial() : initial);
    }
    const set = (next: unknown) =>
      void (react.states[index] = typeof next === "function" ? next(react.states[index]) : next);
    return [react.states[index], set];
  },
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => client,
  useQuery: () => ({ data: account.me, error: null }),
  useMutation: () => ({ mutate: () => undefined }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  useCanGoBack: () => false,
  useLocation: () => account.googleFault,
  Link: () => null,
}));
const toast = vi.hoisted(() => ({ say: vi.fn() }));
vi.mock("../src/toast.js", async (original) => ({ ...(await original<object>()), ...toast }));
vi.mock("../src/features/profile/install.js", () => ({ Install: () => null }));
// without a page there is nowhere to draw what lies over it
vi.mock("../src/features/ui/sheet.js", async (original) => ({
  ...(await original<object>()),
  Sheet: ({ open, children }: ComponentProps<typeof Sheet>) =>
    open ? children(() => undefined) : null,
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: { auth }, readSession: async () => null }));

const key = "present.upgrade";
const email = "petro@example.test";
const password = "a-password-123";
const ok = { data: {}, error: null };
const no = (code: string | undefined, status = 422) => ({ data: {}, error: { code, status } });
let stored: Map<string, string>;

/** The hook as it is after everything that was set until now. */
const upgrade = () => {
  react.next = 0;
  return useUpgrade();
};
const reload = () => void (react.states = []);
const type = (values: Partial<ReturnType<typeof useUpgrade>["values"]>) => {
  for (const [name, value] of Object.entries(values)) upgrade().change(name as "email", value);
};
/** What a person sees, on a screen that has just been opened. */
const screen = (of: () => React.ReactNode = KeepAccess) => {
  react.next = 0;
  return renderToStaticMarkup(createElement(of));
};
const askCode = async () => {
  type({ email, password });
  await upgrade().submit();
};
/** The sheet was open at that step when the page was read anew. */
const wasOpen = (at: string = email) => keepShown({ step: "code", email: at });

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk } },
    interpolation: { escapeValue: false },
  });
});
beforeEach(() => {
  reload();
  stored = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => void stored.set(name, value),
    removeItem: (name: string) => void stored.delete(name),
  });
  toast.say.mockReset();
  for (const mock of [...Object.values(auth), ...Object.values(client)]) {
    mock.mockReset().mockResolvedValue(ok);
  }
});
afterEach(() => vi.unstubAllGlobals());

describe("the step with the code", () => {
  it("shows the address, survives a reload, and keeps the password nowhere (US8.7)", async () => {
    await askCode();
    expect(upgrade()).toMatchObject({ step: "code", askPassword: false, busy: false });
    expect([...stored]).toEqual([[key, email]]);

    wasOpen();
    reload();
    expect(upgrade()).toMatchObject({ step: "code", askPassword: true, values: { email } });
    const html = screen();
    expect(html).toContain(email);
    for (const text of [
      uk.auth.code,
      uk.account.newPassword,
      uk.auth.resend,
      uk.account.otherEmail,
    ])
      expect(html).toContain(text);
    type({ code: " 123456 ", password });
    await upgrade().submit();
    expect(auth.verifyOtp).toHaveBeenCalledWith({ email, token: "123456", type: "email_change" });
    expect(auth.updateUser).toHaveBeenLastCalledWith({ password });
    expect(auth.refreshSession).toHaveBeenCalledOnce();
    expect(client.invalidateQueries).toHaveBeenCalledOnce();
    expect(stored.size).toBe(0);
  });

  it("does not begin when no letter was sent", async () => {
    auth.updateUser.mockResolvedValue(no("over_email_send_rate_limit", 429));
    await askCode();
    expect(upgrade()).toMatchObject({ step: "email", error: "auth.errors.tooMany" });
    expect(stored.size).toBe(0);
  });

  it("stays after a wrong code, and a new one can be asked for; too soon says so", async () => {
    await askCode();
    auth.verifyOtp.mockResolvedValue(no("otp_expired", 403));
    type({ code: "000000" });
    await upgrade().submit();
    expect(upgrade()).toMatchObject({ step: "code", verified: false, error: "auth.errors.code" });
    expect(auth.updateUser).not.toHaveBeenCalledWith({ password });

    auth.updateUser.mockResolvedValueOnce(no("over_email_send_rate_limit", 429));
    await upgrade().resend();
    expect(upgrade()).toMatchObject({ error: "auth.errors.tooMany", resent: false });
    await upgrade().resend();
    expect(upgrade()).toMatchObject({ step: "code", error: undefined, resent: true });
    expect(auth.updateUser).toHaveBeenLastCalledWith({ email });
    wasOpen();
    // in the sheet itself, over which nothing else is said
    expect(screen()).toContain(uk.toast.resent);
    expect(toast.say).not.toHaveBeenCalled();
  });

  it("another address starts anew: no old code, no old address after a reload", async () => {
    await askCode();
    type({ code: "123" });
    upgrade().changeEmail();
    expect(upgrade()).toMatchObject({ step: "email", askPassword: false, values: { code: "" } });
    expect(stored.size).toBe(0);
    type({ email: "other@example.test", password });
    await upgrade().submit();
    expect(stored.get(key)).toBe("other@example.test");
  });

  it("asks for the password again, and not for the used code, when it was not saved", async () => {
    await askCode();
    auth.updateUser.mockResolvedValue(no("weak_password"));
    type({ code: "123456" });
    await upgrade().submit();
    expect(upgrade()).toMatchObject({ verified: true, askPassword: true });
    expect(upgrade().error).toBe("auth.errors.weakPassword");
    wasOpen();
    const html = screen();
    expect(html).toContain(uk.account.newPassword);
    for (const text of [uk.auth.code, uk.auth.resend, uk.account.otherEmail])
      expect(html).not.toContain(text);
    auth.updateUser.mockResolvedValue(ok);
    await upgrade().submit();
    expect(auth.verifyOtp).toHaveBeenCalledOnce();
    expect(stored.size).toBe(0);
  });

  it("ends when the password was saved but the answer was lost", async () => {
    await askCode();
    auth.updateUser.mockResolvedValue(no("same_password"));
    type({ code: "123456" });
    await upgrade().submit();
    expect(upgrade()).toMatchObject({ done: true, error: undefined });
    expect(stored.size).toBe(0);
    expect(screen()).toBe("");
  });

  it("goes on when the answer to the code was lost, and the code is used now", async () => {
    await askCode();
    auth.verifyOtp.mockResolvedValue(no("otp_expired", 403));
    auth.refreshSession.mockResolvedValue({ data: { user: { is_anonymous: true } }, error: null });
    type({ code: "123456" });
    await upgrade().submit();
    expect(upgrade()).toMatchObject({ verified: false, error: "auth.errors.code" });
    auth.refreshSession.mockResolvedValue({ data: { user: { is_anonymous: false } }, error: null });
    await upgrade().submit();
    expect(auth.updateUser).toHaveBeenLastCalledWith({ password });
    expect(upgrade()).toMatchObject({ done: true, error: undefined });
  });

  it("asks only for the password when the page is read again before it is saved", async () => {
    await askCode();
    account.me = { isGuest: false };
    expect(upgrade()).toMatchObject({ step: "code", verified: true, askPassword: true });
    await upgrade().submit();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(stored.size).toBe(0);
    account.me = undefined;
  });

  it("is forgotten with the session, so the next person sees no address", async () => {
    await askCode();
    forgetUpgrade();
    reload();
    expect(upgrade()).toMatchObject({ step: "email", values: { email: "" } });
  });

  it("shows a long or odd address as text", () => {
    const odd = `<img src=x>${"a".repeat(240)}@example.test`;
    stored.set(key, odd);
    wasOpen(odd);
    const html = screen();
    expect(html).not.toContain("<img");
    expect(html).toMatch(/<p class="break-words[^>]*>[^<]*a{240}@example\.test/);
  });
});

describe("an address that somebody took while the letter was on its way (US8.6)", () => {
  it("leads to signing in to that account", async () => {
    await askCode();
    auth.updateUser.mockResolvedValue(no("email_exists"));
    await upgrade().resend();
    expect(upgrade()).toMatchObject({ step: "exists", values: { email, password: "" } });
    expect(stored.size).toBe(0);
  });

  it("does not say there that a new code was sent", async () => {
    await askCode();
    auth.updateUser.mockResolvedValue(no("email_exists"));
    await upgrade().resend();
    expect(upgrade().resent).toBe(false);
  });

  it("the password of that account is not offered for a new one", async () => {
    auth.updateUser.mockResolvedValue(no("email_exists"));
    await askCode();
    type({ password: "of-that-account" });
    upgrade().changeEmail();
    expect(upgrade()).toMatchObject({ step: "email", values: { password: "" } });
  });
});

describe("the sheet after a reload (#25)", () => {
  const opens = (step: Parameters<typeof keepShown>[0]["step"]) => {
    keepShown({ step, email });
    reload();
    return screen();
  };

  it("is closed for who had not opened it, and the banner leads to it", () => {
    const html = screen();
    expect(html).toContain(uk.account.guest);
    expect(html).not.toContain(uk.account.keepHint);
    // also for who closed it while a code is on its way
    stored.set(key, email);
    reload();
    expect(upgrade().step).toBe("code");
    expect(screen()).not.toContain(uk.auth.code);
  });

  it("is open at the same step", () => {
    const ways = opens("ways");
    expect(ways).toContain(uk.account.keepHint);
    expect(ways).toContain(uk.account.byEmail);
    // not switched on, so not offered (#51)
    expect(ways).not.toContain("Google");

    const byEmail = opens("email");
    expect(byEmail).toContain(`value="${email}"`);
    expect(byEmail).toContain(uk.account.sendCode);

    const exists = opens("exists");
    expect(exists).toContain(uk.account.exists);
    expect(exists).toContain(uk.account.merge);
    expect(upgrade()).toMatchObject({ step: "exists", values: { email, password: "" } });
  });

  it("explains that the account of Google is there already, and moves into it (US8.6)", () => {
    vi.stubEnv("VITE_GOOGLE_SIGN_IN", "true");
    account.googleFault = "taken";
    const taken = opens("ways");
    for (const text of [uk.account.exists, uk.account.existsHint, uk.account.mergeGoogle])
      expect(taken).toContain(text);
    // another one can still be added
    expect(taken).toContain(uk.account.google);

    account.googleFault = "cancelled";
    for (const step of ["ways", "exists"] as const) {
      const html = opens(step);
      expect(html).toContain(uk.auth.googleFault.cancelled);
      expect(html.includes(uk.account.exists)).toBe(step === "exists");
    }
    account.googleFault = "";
    vi.unstubAllEnvs();
  });

  it("tells the next person nothing", () => {
    keepShown({ step: "email", email });
    forgetUpgrade();
    expect(stored.size).toBe(0);
  });
});

describe("another address, asked for before the server has answered", () => {
  it("a letter that is sent meanwhile does not bring the old step back", async () => {
    await askCode();
    let answer: (sent: typeof ok) => void = () => undefined;
    auth.updateUser.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const sending = upgrade().resend();
    wasOpen();
    // only what can be pressed is pressed
    const isOpen = !/<button[^>]*disabled=""[^>]*>Інша пошта/.test(screen());
    if (isOpen) upgrade().changeEmail();
    answer(ok);
    await sending;
    expect(upgrade().step).toBe(isOpen ? "email" : "code");
  });
});

describe("the profile once the code is accepted but the password is not saved", () => {
  // the account is a full one from then on (GoTrue: is_anonymous is false), and any reading of
  // it, as on coming back to the tab, says so
  it("still asks for the password (US8.5)", async () => {
    const me: Me = {
      id: "00000000-0000-4000-8000-000000000001",
      displayName: "Петро",
      locale: "uk",
      avatarUrl: null,
      birthday: null,
      isGuest: true,
    };
    vi.stubGlobal("navigator", { language: "uk", userAgent: "" });
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }), addEventListener() {} });
    await askCode();
    auth.updateUser.mockResolvedValue(no("weak_password"));
    type({ code: "123456" });
    await upgrade().submit();
    wasOpen();
    reload();
    account.me = me;
    expect(screen(ProfileScreen)).toContain(uk.account.newPassword);
    reload();
    account.me = { ...me, isGuest: false };
    expect(screen(ProfileScreen)).toContain(uk.account.newPassword);
  });
});
