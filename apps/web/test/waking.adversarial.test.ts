import { QueryObserver, type QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

// T062 without a browser: the hooks are the real ones, run by a React of a few lines.

const react = vi.hoisted(() => ({
  states: [] as unknown[],
  cleanups: [] as (() => void)[],
  client: undefined as unknown,
}));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = react.states.push(initial) - 1;
    return [initial, (next: unknown) => void (react.states[index] = next)];
  },
  useEffect: (effect: () => () => void) => void react.cleanups.push(effect()),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => react.client,
}));
vi.mock("../src/auth/supabase.js", () => ({
  supabase: { auth: { signOut: async () => ({ error: null }) } },
  readSession: async () => session,
}));

let session: "asleep" | null = null;
let answer: (path: string) => Response | Promise<Response>;
let asked: string[];
let client: QueryClient;
let module: typeof import("../src/api/query-client.js");
let calls: typeof import("../src/api/client.js");

const asleep = () => Response.json({ code: "DATABASE_UNAVAILABLE" }, { status: 503 });
const ok = () => Response.json({});

beforeEach(async () => {
  vi.useFakeTimers();
  // what is remembered between screens starts anew for each test
  vi.resetModules();
  calls = await import("../src/api/client.js");
  module = await import("../src/api/query-client.js");
  client = module.createQueryClient();
  Object.assign(react, { states: [], cleanups: [], client });
  session = null;
  asked = [];
  answer = ok;
  vi.stubGlobal("fetch", async (path: string) => {
    asked.push(path);
    return answer(path);
  });
});
afterEach(() => {
  for (const cleanup of react.cleanups) cleanup();
  client.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const read = (path: string) =>
  client.fetchQuery({ queryKey: [path], queryFn: () => calls.api("GET", path) }).catch(() => null);
const isLong = () => react.states[0];

describe("what is taken for a sleeping server", () => {
  it.each([
    [502, true],
    [503, true],
    [504, true],
    [500, false],
    [401, false],
    [403, false],
    [404, false],
    [429, false],
  ])("%s: %s", async (status, sleeps) => {
    answer = () => new Response("<html>", { status });
    const reading = read("groups");
    await pass(60_000);
    await reading;
    expect(module.useIsAsleep()).toBe(sleeps);
    // a server that sleeps is asked by its own screen, a refusal stays one, and anything else
    // is asked three times more
    expect(asked).toHaveLength(status === 500 ? 4 : 1);
  });

  it("not a connection that is lost", async () => {
    answer = () => Promise.reject(new TypeError("Failed to fetch"));
    const reading = read("groups");
    await pass(60_000);
    await reading;
    expect(module.useIsAsleep()).toBe(false);
  });

  it("a session that cannot be renewed is one, and nothing is asked without it", async () => {
    session = "asleep";
    await read("groups");
    expect([module.useIsAsleep(), asked]).toEqual([true, []]);
  });
});

describe("waiting until it wakes", () => {
  const fallAsleep = async () => {
    answer = asleep;
    await read("groups");
    expect(module.useIsAsleep()).toBe(true);
    asked = [];
    module.useWaking();
  };

  it("asks every three seconds, says after half a minute that it is long, and stops", async () => {
    await fallAsleep();
    await pass(2900);
    expect(asked).toEqual([]);
    await pass(200);
    expect(asked).toEqual(["/api/me"]);
    await pass(26_000);
    expect([asked.length, isLong()]).toEqual([9, false]);
    await pass(1000);
    expect([asked.length, isLong()]).toEqual([10, true]);

    answer = ok;
    await pass(3000);
    expect(module.useIsAsleep()).toBe(false);
    const { length } = asked;
    await pass(60_000);
    expect(asked).toHaveLength(length);
  });

  it("reads the screens again before it goes away", async () => {
    await fallAsleep();
    const seen: boolean[] = [];
    vi.spyOn(client, "invalidateQueries").mockImplementation(async () => {
      seen.push(module.useIsAsleep());
    });
    answer = ok;
    await pass(3000);
    expect([seen, module.useIsAsleep()]).toEqual([[true], false]);
  });

  it.each([401, 404, 500])("ends when the answer is another one: %s", async (status) => {
    await fallAsleep();
    answer = () => new Response("", { status });
    await pass(3000);
    expect(module.useIsAsleep()).toBe(false);
  });

  it("goes on when the screens cannot be read yet", async () => {
    answer = asleep;
    // a screen that is open, as the real client knows it
    const screen = new QueryObserver(client, {
      queryKey: ["groups"],
      queryFn: () => calls.api("GET", "groups"),
    });
    react.cleanups.push(screen.subscribe(() => undefined));
    await pass(100);
    expect(module.useIsAsleep()).toBe(true);
    module.useWaking();
    // one connection is there already, the next one is not: it is waking up, not awake
    answer = (path) => (path === "/api/me" ? ok() : asleep());
    asked = [];
    await pass(3100);
    expect(asked).toEqual(["/api/me", "/api/groups"]);
    expect(module.useIsAsleep()).toBe(true);
  });

  it("asks no more once its screen is gone", async () => {
    await fallAsleep();
    let late = (_response: Response) => {};
    answer = () => new Promise((resolve) => (late = resolve));
    await pass(3000);
    for (const cleanup of react.cleanups.splice(0)) cleanup();
    late(asleep());
    await pass(60_000);
    expect(asked).toEqual(["/api/me"]);
  });
});
