import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { fieldOf } from "../src/features/auth/flow.js";
import { useAuthFlow } from "../src/features/auth/use-auth-flow.js";

// The hook is the real one, run by a React of a few lines.

const react = vi.hoisted(() => ({ kept: [] as unknown[], next: 0 }));
const auth = vi.hoisted(() => ({
  signUp: vi.fn(),
  resend: vi.fn(),
  signInWithPassword: vi.fn(),
  resetPasswordForEmail: vi.fn(),
  verifyOtp: vi.fn(),
}));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = react.next++;
    if (!(index in react.kept)) {
      react.kept[index] = typeof initial === "function" ? initial() : initial;
    }
    const set = (next: unknown) =>
      void (react.kept[index] = typeof next === "function" ? next(react.kept[index]) : next);
    return [react.kept[index], set];
  },
  useRef: (initial: unknown) => (react.kept[react.next++] ??= { current: initial }),
}));
const toast = vi.hoisted(() => ({ say: vi.fn() }));
vi.mock("../src/toast.js", async (original) => ({ ...(await original<object>()), ...toast }));
vi.mock("../src/auth/supabase.js", () => ({ supabase: { auth } }));

const email = "alice@example.test";
/** The hook as it is after everything that was set until now. */
const flow = () => {
  react.next = 0;
  return useAuthFlow(vi.fn());
};

beforeEach(() => {
  react.kept = [];
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => void stored.set(name, value),
    removeItem: (name: string) => void stored.delete(name),
  });
  for (const mock of Object.values(auth)) mock.mockReset();
});

const register = async () => {
  flow().go("register");
  flow().change("email", email);
  flow().change("password", "a-password-123");
  await flow().submit();
};

describe("registering (US1.2)", () => {
  it.each([
    ["says so", { data: { user: null }, error: { code: "user_already_exists", status: 422 } }],
    ["hides it", { data: { user: { identities: [] } }, error: null }],
  ])("with a taken address leads to signing in when the server %s", async (_name, answer) => {
    auth.signUp.mockResolvedValue(answer);
    await register();
    expect(flow()).toMatchObject({
      step: "signIn",
      error: "auth.errors.taken",
      values: { email, password: "" },
    });
  });

  it("with a new address asks for the code", async () => {
    auth.signUp.mockResolvedValue({ data: { user: { identities: [{}] } }, error: null });
    await register();
    expect(flow()).toMatchObject({ step: "confirm", error: undefined });
  });
});

it("sends one new code at a time (#40)", async () => {
  auth.signUp.mockResolvedValue({ data: { user: { identities: [{}] } }, error: null });
  await register();
  flow().onCaptcha("token");
  auth.resend.mockResolvedValue({ error: null });
  const first = flow().sendNewCode();
  expect(flow()).toMatchObject({ canResend: false, canSubmit: false });
  await Promise.all([first, flow().sendNewCode()]);
  expect(auth.resend).toHaveBeenCalledOnce();
  expect(toast.say.mock.calls).toEqual([["resent"]]);
  flow().onCaptcha("another");
  expect(flow()).toMatchObject({ canResend: true });
  // the code is sent once it is whole (#18)
  flow().change("code", "48190");
  expect(flow().canSubmit).toBe(false);
  flow().change("code", "481902");
  expect(flow().canSubmit).toBe(true);
});

describe("what was refused (#21)", () => {
  it("is about a field, and is taken back once something else is typed", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { code: "invalid_credentials" } });
    flow().go("signIn");
    await flow().submit();
    expect(fieldOf(flow().error)).toBe("password");
    flow().change("email", email);
    expect(flow().error).toBeUndefined();
  });

  it("leaves a word about the whole form while the person types", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: { code: "over_request_rate_limit" } });
    flow().go("signIn");
    await flow().submit();
    flow().change("email", email);
    expect(flow().error).toBe("auth.errors.tooMany");
    expect(fieldOf(flow().error)).toBeUndefined();
  });

  it("a code is followed by an empty field and a new letter, also for a new password", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    auth.verifyOtp.mockResolvedValue({ error: { code: "otp_expired" } });
    flow().go("forgot");
    flow().change("email", email);
    await flow().submit();
    flow().change("code", "481902");
    await flow().submit();
    expect(flow()).toMatchObject({ step: "reset", error: "auth.errors.code" });

    flow().onCaptcha("token");
    expect(await flow().sendNewCode()).toBe(true);
    expect(auth.resetPasswordForEmail).toHaveBeenLastCalledWith(email, { captchaToken: "token" });
    expect(auth.resend).not.toHaveBeenCalled();
    expect(flow()).toMatchObject({ step: "reset", error: undefined, values: { code: "" } });
  });
});

it("leads back to where registering was chosen, and from a code to signing in (#21)", async () => {
  flow().go("register");
  expect(flow().before).toBe("welcome");
  flow().go("welcome");
  flow().go("signIn");
  expect(flow().before).toBe("welcome");
  flow().go("register");
  expect(flow().before).toBe("signIn");
  flow().go("confirm");
  expect(flow().before).toBe("signIn");
});
