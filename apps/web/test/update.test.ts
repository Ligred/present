import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { keepUpToDate, mayTakeOver } from "../src/update.js";

// How an installed app gets its next version (#28), with the browser's side of it played here.

describe("a new version may take over", () => {
  it("when nothing is open and nothing is being sent", () => {
    expect(mayTakeOver({ forms: 0, open: 0, changes: 0, toasts: 0 })).toBe(true);
  });

  it.each([
    ["a form", { forms: 1, open: 0, changes: 0, toasts: 0 }],
    ["a sheet or a question", { forms: 0, open: 1, changes: 0, toasts: 0 }],
    ["a change on its way", { forms: 0, open: 0, changes: 1, toasts: 0 }],
    ["a word on what was done", { forms: 0, open: 0, changes: 0, toasts: 1 }],
  ])("not over %s", (_name, page) => {
    expect(mayTakeOver(page)).toBe(false);
  });
});

class Worker extends EventTarget {
  postMessage = vi.fn();
}
type Side = "installing" | "waiting";

let page: EventTarget & { location: { reload: () => void } };
let reload: ReturnType<typeof vi.fn<() => void>>;
let isFree: boolean;
let container: EventTarget & { controller: unknown };
let registration: EventTarget & Record<Side, Worker | null> & { update: () => Promise<void> };
let looks: number;
let moment: () => void;

function open(controller: unknown = new Worker()) {
  container = Object.assign(new EventTarget(), { controller });
  looks = 0;
  registration = Object.assign(new EventTarget(), {
    installing: null,
    waiting: null,
    update: async () => void (looks += 1),
  });
  moment = keepUpToDate(
    registration as unknown as ServiceWorkerRegistration,
    container as unknown as ServiceWorkerContainer,
    () => isFree,
  );
}

/** The browser has found a new version and made it ready. */
function arrive() {
  const worker = new Worker();
  registration.installing = worker;
  registration.dispatchEvent(new Event("updatefound"));
  Object.assign(registration, { installing: null, waiting: worker });
  worker.dispatchEvent(new Event("statechange"));
  return worker;
}
/** The new version answers for the page from now on. */
function control() {
  registration.waiting = null;
  container.dispatchEvent(new Event("controllerchange"));
}

beforeEach(() => {
  vi.useFakeTimers();
  reload = vi.fn<() => void>();
  page = Object.assign(new EventTarget(), { location: { reload } });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", { visibilityState: "visible" });
  isFree = true;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("an app that stays open", () => {
  it("looks for a version when it is opened again and every hour, and not in the background", () => {
    open();
    expect(looks).toBe(0);
    page.dispatchEvent(new Event("visibilitychange"));
    expect(looks).toBe(1);
    vi.advanceTimersByTime(60 * 60_000);
    expect(looks).toBe(2);
    vi.stubGlobal("document", { visibilityState: "hidden" });
    page.dispatchEvent(new Event("visibilitychange"));
    expect(looks).toBe(2);
  });

  it("goes over to it at once when it is free", () => {
    open();
    const worker = arrive();
    expect(worker.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
    expect(reload).not.toHaveBeenCalled();
    control();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("waits while something is unfinished", () => {
    open();
    isFree = false;
    const worker = arrive();
    page.dispatchEvent(new Event("visibilitychange"));
    expect(worker.postMessage).not.toHaveBeenCalled();
    isFree = true;
    moment();
    expect(worker.postMessage).toHaveBeenCalledOnce();
  });

  it("is not loaded anew over a form when another tab went over", () => {
    open();
    isFree = false;
    control();
    expect(reload).not.toHaveBeenCalled();
    isFree = true;
    moment();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("with a form open for hours goes over once, to the newest version, and then stays", () => {
    open();
    isFree = false;
    const passed = arrive();
    vi.advanceTimersByTime(3 * 60 * 60_000);
    const newest = arrive();
    vi.advanceTimersByTime(3 * 60 * 60_000);
    moment();
    expect([looks, reload.mock.calls.length]).toEqual([6, 0]);

    isFree = true;
    vi.advanceTimersByTime(60 * 60_000);
    expect(passed.postMessage).not.toHaveBeenCalled();
    expect(newest.postMessage).toHaveBeenCalledOnce();
    control();
    expect(reload).toHaveBeenCalledOnce();

    // the page that was loaded anew: nothing of the one before is left
    vi.clearAllTimers();
    page = Object.assign(new EventTarget(), { location: { reload } });
    vi.stubGlobal("window", page);
    open();
    page.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(5 * 60 * 60_000);
    moment();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("is not loaded anew for its very first version, only for the next", () => {
    open(null);
    control();
    expect(reload).not.toHaveBeenCalled();
    arrive();
    control();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("notices a version that was being made ready as it started", () => {
    const worker = new Worker();
    open();
    registration = Object.assign(new EventTarget(), {
      installing: worker,
      waiting: null,
      update: async () => undefined,
    });
    keepUpToDate(
      registration as unknown as ServiceWorkerRegistration,
      container as unknown as ServiceWorkerContainer,
      () => true,
    );
    Object.assign(registration, { installing: null, waiting: worker });
    worker.dispatchEvent(new Event("statechange"));
    expect(worker.postMessage).toHaveBeenCalledOnce();
  });
});
