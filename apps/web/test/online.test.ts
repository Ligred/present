import { beforeEach, expect, it, vi } from "vite-plus/test";

// Another try when the browser says that there is no connection (#15).

const store = vi.hoisted(() => ({
  watch:
    (_onChange: () => void): (() => void) =>
    () => {},
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (subscribe: typeof store.watch, read: () => unknown) => {
    store.watch = subscribe;
    return read();
  },
}));

let page: EventTarget;
let online: typeof import("../src/features/shell/use-online.js");

beforeEach(async () => {
  vi.resetModules();
  page = new EventTarget();
  vi.stubGlobal("window", page);
  vi.stubGlobal("navigator", { onLine: false });
  online = await import("../src/features/shell/use-online.js");
});

it("asks the server, and goes on once it has answered anything", async () => {
  const back = vi.fn();
  page.addEventListener("online", back);
  vi.stubGlobal("fetch", async () => {
    throw new TypeError("Failed to fetch");
  });
  expect(await online.lookForServer()).toBe(false);
  expect(back).not.toHaveBeenCalled();
  expect(online.useOnline()).toBe(false);

  const fetched = vi.fn(async () => Response.json({}, { status: 503 }));
  vi.stubGlobal("fetch", fetched);
  expect(await online.lookForServer()).toBe(true);
  expect(fetched).toHaveBeenCalledWith(
    "/api/health",
    expect.objectContaining({ cache: "no-store" }),
  );
  // so that what waits for a connection goes on too
  expect(back).toHaveBeenCalledOnce();
  expect(online.useOnline()).toBe(true);
});

it("believes the browser again when the connection is lost the next time", async () => {
  vi.stubGlobal("fetch", async () => Response.json({}));
  online.useOnline();
  const change = vi.fn();
  const stop = store.watch(change);
  await online.lookForServer();
  page.dispatchEvent(new Event("offline"));
  expect(online.useOnline()).toBe(false);
  expect(change).toHaveBeenCalledTimes(2);
  stop();
});
