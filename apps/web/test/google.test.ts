import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// #51, FR-006: the trip to Google and back, with the real library and no browser: the few parts of
// one that it looks for are stood in for.

const now = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("../src/toast.js", () => ({ say: now.toast }));

const token = "the-secret-token";
const origin = "https://present.test";
const session = (id: string, anonymous = false) => ({
  access_token: `token-of-${id}`,
  refresh_token: "refresh",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id, is_anonymous: anonymous },
});
const guest = session("guest", true);

let opened: string[];
let sent: string[];
let answer: () => Response;
const storage = () => {
  const stored = new Map<string, string>();
  return {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => void stored.set(name, value),
    removeItem: (name: string) => void stored.delete(name),
  };
};

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.test");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "made-up");
  [opened, sent] = [[], []];
  now.toast.mockReset();
  const localStorage = storage();
  vi.stubGlobal("localStorage", localStorage);
  vi.stubGlobal("sessionStorage", storage());
  vi.stubGlobal("document", { visibilityState: "hidden", addEventListener: () => undefined });
  vi.stubGlobal("window", {
    localStorage,
    location: new URL(origin),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout,
  });
  answer = () => Response.json({ url: "https://accounts.google.test/" });
  vi.stubGlobal("fetch", async (address: string | URL, init: RequestInit = {}) => {
    sent.push(`${String(address)} ${String(init.body ?? "")}`);
    return answer();
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** The app on a page, for who has such a session. */
async function at(address: string, signedIn?: object) {
  const url = new URL(address, origin);
  Object.assign(window, {
    location: Object.assign(url, { assign: (next: string) => void opened.push(next) }),
  });
  if (signedIn) localStorage.setItem("sb-auth-auth-token", JSON.stringify(signedIn));
  return import("../src/features/auth/google.js");
}
const back = (query: string) => ({ pathname: "/google", searchStr: query });
const shown = () => sessionStorage.getItem("present.upgrade.shown");
const remembered = () => sessionStorage.getItem("present.merge");

describe("no address tells a token", () => {
  it.each([`/invite#${token}`, `/shared#${token}`])("signing in from %s", async (page) => {
    const { leaveForGoogle } = await at(page);
    expect(await leaveForGoogle("signIn")).toBeNull();

    const [address = ""] = opened;
    expect(opened).toHaveLength(1);
    const { host, searchParams } = new URL(address);
    expect(host).toBe("auth.test");
    expect(searchParams.get("redirect_to")).toBe(`${origin}/google`);
    expect(`${opened.join()} ${sent.join()}`).not.toContain(token);
  });

  it("nor for a guest who adds Google, or moves into the account that has it", async () => {
    const { leaveForGoogle } = await at(`/profile#${token}`, guest);
    expect(await leaveForGoogle("link")).toBeNull();
    expect(sent[0]).toContain(`redirect_to=${encodeURIComponent(`${origin}/google`)}&`);

    answer = () => Response.json(guest);
    expect(await leaveForGoogle("move")).toBeNull();
    expect(remembered()).toBe("token-of-guest");
    expect(opened).toHaveLength(2);
    expect(`${opened.join()} ${sent.join()}`).not.toContain(token);
  });
});

describe("coming back", () => {
  it("signs in and goes on from the same page", async () => {
    const { leaveForGoogle, comeBack } = await at(`/invite#${token}`);
    await leaveForGoogle("signIn");
    answer = () => Response.json(session("olya"));
    expect(await comeBack(back("?code=one-time"))).toEqual({
      href: `/invite#${token}`,
      state: {},
    });
    expect(sent.at(-1)).toMatch(/grant_type=pkce .*"auth_code":"one-time"/);
    expect(localStorage.getItem("sb-auth-auth-token")).toContain("token-of-olya");
    expect(sessionStorage.getItem("present.google")).toBeNull();
    expect(now.toast).not.toHaveBeenCalled();
  });

  it("a guest who added Google is told so, and is asked no more", async () => {
    const { leaveForGoogle, comeBack } = await at("/profile", guest);
    sessionStorage.setItem("present.upgrade.shown", '{"step":"ways","email":""}');
    // from a trip that had no return
    sessionStorage.setItem("present.merge", "old");
    await leaveForGoogle("link");
    answer = () => Response.json(session("guest"));
    expect((await comeBack(back("?code=one-time"))).href).toBe("/profile");
    expect(now.toast).toHaveBeenCalledExactlyOnceWith("upgraded");
    expect([shown(), remembered()]).toEqual([null, null]);
  });

  it("a guest who signed in to their account is still to be moved", async () => {
    const { leaveForGoogle, comeBack } = await at("/profile", guest);
    answer = () => Response.json(guest);
    await leaveForGoogle("move");
    answer = () => Response.json(session("olya"));
    expect((await comeBack(back("?code=one-time"))).state).toEqual({});
    expect(remembered()).toBe("token-of-guest");
    expect(now.toast).not.toHaveBeenCalled();
  });

  it.each([
    ["cancelled", "?error=access_denied&error_description=The+user+denied"],
    ["taken", "?error=invalid_request&error_code=identity_already_exists"],
    ["taken", "?error=invalid_request&error_code=email_exists"],
    ["failed", "?error=access_denied&error_code=user_banned"],
    ["failed", "?error=server_error&error_code=unexpected_failure"],
    ["failed", "?code=used-up"],
  ])("%s: %s leaves the guest and the sheet as they were", async (googleFault, query) => {
    const { leaveForGoogle, comeBack } = await at("/profile", guest);
    sessionStorage.setItem("present.upgrade.shown", '{"step":"ways","email":""}');
    answer = () => Response.json(guest);
    await leaveForGoogle("move");
    answer = () => Response.json({ error_code: "flow_state_not_found" }, { status: 404 });
    expect(await comeBack(back(query))).toEqual({ href: "/profile", state: { googleFault } });
    expect(localStorage.getItem("sb-auth-auth-token")).toContain("token-of-guest");
    expect(shown()).not.toBeNull();
    // whoever signs in here next gets nothing of theirs
    expect(remembered()).toBeNull();
    expect(now.toast).not.toHaveBeenCalled();
  });
});

it("an address with an answer signs nobody in or out outside of a trip", async () => {
  const { isFromGoogle } = await at("/?code=made-up&error=made-up", guest);
  const { readSession } = await import("../src/auth/supabase.js");
  expect(await readSession()).toMatchObject({ access_token: "token-of-guest" });
  expect(sent).toEqual([]);
  expect(isFromGoogle({ pathname: "/", searchStr: "?error=made-up" })).toBe(false);
});
