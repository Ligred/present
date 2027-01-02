import { createMemoryHistory } from "@tanstack/react-router";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { loadPending, savePending } from "../src/features/auth/flow.js";
import { router } from "../src/router.js";

// What is settled before any screen is shown.

const now = vi.hoisted(() => ({ session: null as unknown }));
const auth = vi.hoisted(() => ({ exchangeCodeForSession: vi.fn() }));

vi.mock("../src/auth/supabase.js", () => ({
  supabase: { auth },
  readSession: async () => now.session,
  hasSession: async () => now.session !== null,
}));
vi.mock("../src/features/profile/install.js", () => ({ Install: () => null }));

const someone = { user: { is_anonymous: false } };
const guest = { user: { is_anonymous: true } };

beforeEach(() => {
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key),
  });
  vi.stubGlobal("window", { addEventListener: () => undefined, scrollTo: () => undefined });
  auth.exchangeCodeForSession.mockReset().mockResolvedValue({ data: {}, error: null });
});

/** Opens the app at an address, and says where it ends up. */
async function open(address: string) {
  router.update({
    ...router.options,
    isServer: false,
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  await router.load();
  const { href, state } = router.history.location;
  return { href, fault: state.googleFault, steps: router.history.length };
}

it.each([
  ["an account", "welcome", someone],
  ["nobody signed in", "confirm", null],
  ["a guest, who may be making an account", "confirm", guest],
  ["a server that does not say who it is", "confirm", "asleep"],
])("the code that a reload waits for, with %s: %s", async (_who, step, session) => {
  now.session = session;
  savePending("confirm", "olya@example.test");
  await open("/invite#invite-token");
  expect(loadPending().step).toBe(step);
});

describe("the way back from Google (#51)", () => {
  const leave = (from: string, errand = "signIn") =>
    sessionStorage.setItem("present.google", JSON.stringify({ errand, from }));

  it.each(["/invite#invite-token", "/shared#share-token", "/welcome?return=%2Flists"])(
    "goes on from %s, and the address of the answer is gone",
    async (from) => {
      now.session = null;
      leave(from);
      expect(await open("/google?code=one-time")).toEqual({
        href: from,
        fault: undefined,
        steps: 1,
      });
      expect(auth.exchangeCodeForSession).toHaveBeenCalledExactlyOnceWith("one-time");
      expect(sessionStorage.getItem("present.google")).toBeNull();

      leave(from);
      const refused = { href: from, fault: "cancelled", steps: 1 };
      expect(await open("/google?error=access_denied&error_description=No")).toEqual(refused);
      // a trip that took too long is answered at the start page
      leave(from);
      const late = "/?error=invalid_request&error_code=bad_oauth_state";
      expect(await open(late)).toEqual({ ...refused, fault: "failed" });
    },
  );

  it("leads to the start when nobody knows of a trip", async () => {
    now.session = someone;
    for (const address of ["/google", "/google?code=old"]) {
      expect((await open(address)).href).toBe("/");
    }
    expect((await open("/?error=made-up")).fault).toBeUndefined();
  });
});
