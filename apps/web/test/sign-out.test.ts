import type { Me } from "@present/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { ProfileScreen } from "../src/features/profile/profile-screen.js";

const page = vi.hoisted(() => ({
  signOut: vi.fn(async () => ({ error: { status: 500 } })),
  navigate: vi.fn(),
  press: async () => undefined as void,
}));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ navigate: page.navigate }),
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: { auth: { signOut: page.signOut } } }));
vi.mock("../src/api/me.js", () => ({
  useMe: () => ({ data: { id: "", displayName: "", isGuest: false } as Me }),
  useUpdateMe: () => ({}),
}));
vi.mock("../src/api/groups.js", () => ({ useIsGroupless: () => false }));
vi.mock("../src/features/account/leaving.js", () => ({
  Leaving: ({ onSignOut }: { onSignOut: () => Promise<void> }) => {
    page.press = onSignOut;
    return null;
  },
}));
vi.mock("../src/features/shell/back-link.js", () => ({ BackLink: () => null }));
vi.mock("../src/features/profile/account.js", () => ({ Account: () => null }));
vi.mock("../src/features/profile/install.js", () => ({ Install: () => null }));

it("signing out is for this device, and leads away whatever the server answers", async () => {
  vi.stubGlobal("navigator", { language: "uk" });
  vi.stubGlobal("localStorage", { getItem: () => null });
  vi.stubGlobal("sessionStorage", { getItem: () => null });
  renderToStaticMarkup(createElement(ProfileScreen));
  await page.press();
  // the library removes a local session before it asks the server, and a global one after
  expect(page.signOut).toHaveBeenCalledWith({ scope: "local" });
  expect(page.navigate).toHaveBeenCalledWith({ to: "/welcome", replace: true });
});
