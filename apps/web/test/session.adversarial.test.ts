import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// T062, "sign-in included": the real library with a sign-in server that sleeps. No browser, so
// the few parts of one that the library looks for are stood in for.

const key = "sb-auth-auth-token";
let stored: Map<string, string>;
let answer: () => Response | Promise<Response>;
let asked: number;

const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const sessionUntil = (seconds: number) => {
  const now = Math.floor(Date.now() / 1000);
  const claims = { sub: "00000000-0000-4000-8000-000000000001", exp: now + seconds };
  return {
    access_token: `${encoded({ alg: "none", typ: "JWT" })}.${encoded(claims)}.${encoded({})}`,
    refresh_token: "made-up",
    token_type: "bearer",
    expires_in: seconds,
    expires_at: now + seconds,
    user: { id: claims.sub },
  };
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubEnv("VITE_SUPABASE_URL", "http://auth.test");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "made-up");
  stored = new Map();
  asked = 0;
  const storage = {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => void stored.set(name, value),
    removeItem: (name: string) => void stored.delete(name),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("document", { visibilityState: "hidden" });
  vi.stubGlobal("window", {
    localStorage: storage,
    location: { href: "http://localhost/" },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    setTimeout: (done: () => void, ms: number) => setTimeout(done, ms),
  });
  vi.stubGlobal("fetch", async () => {
    asked += 1;
    return answer();
  });
  answer = () => Response.json({}, { status: 500 });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** Opens the app with what is stored, and waits for `readSession` as long as a person would. */
async function open(session?: object) {
  if (session) stored.set(key, JSON.stringify(session));
  const { readSession, hasSession } = await import("../src/auth/supabase.js");
  const start = Date.now();
  let took = Infinity;
  const reading = readSession().finally(() => {
    took = Date.now() - start;
  });
  await vi.advanceTimersByTimeAsync(10_000);
  return { found: await reading, took, hasSession, readSession };
}
const failing = (status: number, body: object = {}) => {
  answer = () => Response.json(body, { status });
};

describe("the session at the start", () => {
  it("is none for somebody new, without asking anybody", async () => {
    const { found, hasSession } = await open();
    expect([found, await hasSession(), asked]).toEqual([null, false, 0]);
  });

  it("is there at once while it lasts, whatever the server does", async () => {
    const { found, took } = await open(sessionUntil(3600));
    expect(found).toMatchObject({ refresh_token: "made-up" });
    expect([took < 100, asked]).toEqual([true, 0]);
  });

  it.each<[string, () => Response | Promise<Response>]>([
    ["is paused", () => new Response("Project paused", { status: 540 })],
    ["is not there", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["is behind a gateway without it", () => new Response("<html>", { status: 502 })],
    ["is starting", () => new Response("", { status: 503 })],
    ["is too slow for the gateway", () => new Response("", { status: 504 })],
    ["says nothing", () => new Promise(() => undefined)],
  ])("waits, and is not lost, when the server %s", async (_name, act) => {
    answer = act;
    const { found, took, hasSession } = await open(sessionUntil(-60));
    expect(found).toBe("asleep");
    // nobody looks at nothing for longer than this
    expect(took).toBeLessThanOrEqual(4000);
    expect(stored.get(key)).toContain("made-up");
    const signedIn = hasSession();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await signedIn).toBe(true);
  });

  it("is renewed once the server is awake", async () => {
    failing(540);
    const { found, readSession } = await open(sessionUntil(-60));
    expect(found).toBe("asleep");
    const renewed = { ...sessionUntil(3600), refresh_token: "renewed" };
    answer = () => Response.json(renewed);
    await vi.advanceTimersByTimeAsync(60_000);
    const again = readSession();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await again).toMatchObject({ refresh_token: "renewed" });
  });

  it("is over when the server says so", async () => {
    failing(400, { code: "refresh_token_not_found", message: "Invalid Refresh Token" });
    const { found, took } = await open(sessionUntil(-60));
    expect(found).toBeNull();
    expect(took).toBeLessThan(4000);
    expect(stored.has(key)).toBe(false);
  });

  it("is not over when the server is there and only its database is not", async () => {
    // what the sign-in server answers while the database behind it starts
    failing(500, { code: "unexpected_failure", message: "Database error" });
    const { found } = await open(sessionUntil(-60));
    expect(found).toBe("asleep");
    expect(stored.get(key)).toContain("made-up");
  });
});

describe("what a sign-in form says", () => {
  it("is that the server wakes up only when it does", async () => {
    const { errorKey } = await import("../src/features/auth/flow.js");
    vi.stubGlobal("navigator", { onLine: true });
    for (const status of [0, 502, 503, 504]) {
      const error = new AuthRetryableFetchError("Project paused", status);
      expect([status, errorKey(error)]).toEqual([status, "auth.errors.asleep"]);
    }
    expect(errorKey(new AuthRetryableFetchError("mail", 500))).toBe("auth.errors.generic");
    expect(errorKey(new AuthApiError("no", 400, "invalid_credentials"))).toBe(
      "auth.errors.credentials",
    );
    expect(errorKey(new AuthApiError("no", 503, undefined))).toBe("auth.errors.generic");
    vi.stubGlobal("navigator", { onLine: false });
    expect(errorKey(new AuthRetryableFetchError("Failed to fetch", 0))).toBe("auth.errors.generic");
  });
});
