import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vite-plus/test";
import { SharedScreen } from "../src/features/wishlists/shared-screen.js";

const pending = vi.hoisted(() => ({ step: "reset" }));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useLocation: () => "share-token",
  Navigate: () => "list",
}));
vi.mock("../src/auth/use-session.js", () => ({ useSession: () => true }));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
vi.mock("../src/api/wishlists.js", () => ({
  useShared: () => ({ data: { role: "reader", id: "l" }, error: null, failureReason: null }),
}));
vi.mock("../src/features/auth/auth-screen.js", () => ({ AuthScreen: () => "sign-in form" }));

beforeEach(() => {
  vi.stubGlobal("sessionStorage", { getItem: () => JSON.stringify({ ...pending, email: "a@b" }) });
});

it("keeps the form after the code is accepted, until the password is saved (#36)", () => {
  const show = () => renderToStaticMarkup(createElement(SharedScreen));
  expect(show()).toBe("sign-in form");
  pending.step = "welcome";
  expect(show()).toBe("list");
});
