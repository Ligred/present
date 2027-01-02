import { QueryObserver, type QueryClient } from "@tanstack/react-query";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { api, ApiError, isUnanswered } from "../src/api/client.js";
import { createQueryClient, useIsAsleep } from "../src/api/query-client.js";
import { Failure } from "../src/features/ui/failure.js";

// A request on a connection that has stalled (#34).

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));

let client: QueryClient;
/** What the server does after the request; by default nothing at all. */
let begin: (signal: AbortSignal) => Promise<Response>;

const never = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason as Error));
  });

beforeEach(() => {
  vi.useFakeTimers();
  // the real one counts with a clock that a test cannot move
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const stop = new AbortController();
    setTimeout(() => stop.abort(new DOMException("too late", "TimeoutError")), ms);
    return stop.signal;
  });
  begin = never;
  vi.stubGlobal("fetch", (_path: string, init?: RequestInit) =>
    begin(init?.signal ?? new AbortController().signal),
  );
  client = createQueryClient();
});
afterEach(() => {
  client.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

/** How a request ended, or undefined while it goes on. */
function send(method: string, path: string) {
  const end: { error?: unknown } = {};
  api(method, path, method === "GET" ? undefined : {}).catch((error: unknown) => {
    end.error = error;
  });
  return end;
}

describe("a request that gets no answer", () => {
  it("is a sleeping server after 15 seconds, when a screen reads", async () => {
    const screen = new QueryObserver(client, {
      queryKey: ["groups"],
      queryFn: () => api("GET", "groups"),
    });
    const close = screen.subscribe(() => undefined);
    await vi.advanceTimersByTimeAsync(14_900);
    expect(useIsAsleep()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(useIsAsleep()).toBe(true);
    close();
  });

  it.each(["invites/preview", "shared", "link-preview"])(
    "is one too for a question asked with a POST: %s",
    async (path) => {
      const end = send("POST", path);
      await vi.advanceTimersByTimeAsync(15_100);
      expect(end.error).toEqual(new ApiError(503, "DATABASE_UNAVAILABLE"));
    },
  );

  it("leaves it open after 30 seconds whether a change was made", async () => {
    const end = send("PATCH", "me");
    await vi.advanceTimersByTimeAsync(29_900);
    expect(end.error).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(isUnanswered(end.error)).toBe(true);
    const said = renderToStaticMarkup(createElement(Failure, { error: end.error as Error }));
    expect(said).toContain("errors.unanswered");
  });

  it("ends the same way when the answer stops in the middle", async () => {
    begin = async (signal) => {
      const body = new ReadableStream({
        start: (stream) => signal.addEventListener("abort", () => stream.error(signal.reason)),
      });
      return new Response(body);
    };
    const end = send("GET", "groups");
    await vi.advanceTimersByTimeAsync(15_100);
    expect(end.error).toEqual(new ApiError(503, "DATABASE_UNAVAILABLE"));
  });
});

it("another failure stays what it is", async () => {
  begin = async () => Response.json({ code: "GROUP_FULL" }, { status: 409 });
  await expect(api("POST", "groups", {})).rejects.toEqual(new ApiError(409, "GROUP_FULL"));
  begin = () => Promise.reject(new TypeError("Failed to fetch"));
  await expect(api("GET", "groups")).rejects.toThrow("Failed to fetch");
});
