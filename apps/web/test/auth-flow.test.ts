import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useAuthFlow } from "../src/features/auth/use-auth-flow.js";

// The hook is the real one, run by a React of a few lines.

const react = vi.hoisted(() => ({ kept: [] as unknown[], next: 0 }));
const auth = vi.hoisted(() => ({ signUp: vi.fn(), resend: vi.fn() }));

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
