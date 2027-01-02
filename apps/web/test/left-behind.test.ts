import { beforeEach, expect, it, vi } from "vite-plus/test";
import { loadPending, savePending } from "../src/features/auth/flow.js";
import { router } from "../src/router.js";

const now = vi.hoisted(() => ({ session: null as unknown }));

vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => now.session }));
vi.mock("../src/features/profile/install.js", () => ({ Install: () => null }));

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
});

it.each([
  ["an account", "welcome", { user: { is_anonymous: false } }],
  ["nobody signed in", "confirm", null],
  ["a guest, who may be making an account", "confirm", { user: { is_anonymous: true } }],
  ["a server that does not say who it is", "confirm", "asleep"],
])("the code that a reload waits for, with %s: %s", async (_who, step, session) => {
  now.session = session;
  savePending("confirm", "olya@example.test");
  await router.routeTree.options.beforeLoad?.({} as never);
  expect(loadPending().step).toBe(step);
});
