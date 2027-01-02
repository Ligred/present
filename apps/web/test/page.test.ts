import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

// What a page does to the tab and to the keyboard (#48), with the effects of React run by hand.

const react = vi.hoisted(() => ({
  effect: (): (() => void) | undefined => undefined,
  focus: () => {},
  isCovered: false,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useRef: () => ({ current: { focus: () => react.focus() } }),
  useContext: () => react.isCovered,
  useEffect: (effect: typeof react.effect) => void (react.effect = effect),
}));

const page = { title: "present" };
const location = { pathname: "/lists" };
let usePage: (title: string) => unknown;
let focused: string[];

/** Shows a page, and returns how to take it away. */
function show(title: string, pathname = location.pathname) {
  location.pathname = pathname;
  react.focus = () => void focused.push(title);
  usePage(title);
  return react.effect();
}

beforeEach(async () => {
  vi.resetModules();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { location });
  ({ usePage } = await import("../src/features/shell/use-page.js"));
  Object.assign(react, { isCovered: false });
  location.pathname = "/lists";
  focused = [];
});

describe("a page", () => {
  it("names the tab, and nothing does while the next one loads", () => {
    const leave = show("Lists");
    expect(page.title).toBe("Lists · present");
    leave?.();
    expect(page.title).toBe("present");
  });

  it("gets the keyboard after each navigation, and not when the app opens", () => {
    show("Lists");
    expect(focused).toEqual([]);
    show("People", "/people");
    show("Lists", "/lists");
    expect(focused).toEqual(["People", "Lists"]);
  });

  it("does not take it when only its name changes", () => {
    show("Lists");
    show("My wishes", "/lists/1");
    show("Our wishes");
    expect(focused).toEqual(["My wishes"]);
  });

  it("does neither behind the word on the connection, and both once that is gone", () => {
    show("Lists");
    show("No connection");
    react.isCovered = true;
    show("People", "/people");
    expect([page.title, focused]).toEqual(["No connection · present", []]);
    react.isCovered = false;
    show("People");
    expect([page.title, focused]).toEqual(["People · present", ["People"]]);
  });
});
