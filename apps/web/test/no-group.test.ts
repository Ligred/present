import type { Me } from "@present/contracts";
import i18next from "i18next";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useAcceptInvite, useGroups } from "../src/api/groups.js";
import { createQueryClient } from "../src/api/query-client.js";
import { Language } from "../src/features/profile/preferences.js";
import { ProfileScreen } from "../src/features/profile/profile-screen.js";
import { Shell } from "../src/features/shell/shell.js";
import type { Sheet } from "../src/features/ui/sheet.js";
import { uk } from "../src/i18n/uk.js";

// FR-013, #39: the API refuses everything to a guest whose group is gone.

const page = vi.hoisted(() => ({
  reads: {} as Record<string, unknown>,
  read: undefined as unknown,
  change: undefined as unknown,
  client: { removeQueries: vi.fn(), invalidateQueries: vi.fn() },
  mutate: vi.fn(),
  choose: undefined as ((value: string) => void) | undefined,
}));

vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => page.client,
  useQuery: (options: { queryKey: unknown[]; queryFn: () => unknown; enabled?: boolean }) => {
    page.read = options.queryFn;
    const isRead = options.enabled !== false;
    return { data: isRead ? page.reads[String(options.queryKey[0])] : undefined, error: null };
  },
  useMutation: (options: unknown) => {
    page.change = options;
    return { mutate: page.mutate };
  },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  useCanGoBack: () => false,
  Outlet: () => "the page",
  Link: ({ to }: { to: string }) => `link to ${to}`,
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));
vi.mock("../src/features/profile/install.js", () => ({ Install: () => null }));
vi.mock("../src/features/ui/choice.js", () => ({
  Choice: ({ onChange }: { onChange: (value: string) => void }) => {
    page.choose = onChange;
    return null;
  },
}));
// what is in a sheet without opening it
vi.mock("../src/features/ui/sheet.js", async (original) => ({
  ...(await original<object>()),
  Sheet: ({ trigger, title, children }: ComponentProps<typeof Sheet>) =>
    title === uk.profile.language ? children(() => undefined) : trigger,
}));

const me: Me = {
  id: "00000000-0000-4000-8000-000000000001",
  displayName: "Петро",
  locale: "uk",
  avatarUrl: null,
  birthday: null,
  isGuest: true,
};

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: "uk", resources: { uk: { translation: uk } } });
});
beforeEach(() => {
  page.reads = { me, groups: [] };
  vi.stubGlobal("navigator", { language: "uk", onLine: true, userAgent: "" });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
  vi.stubGlobal("sessionStorage", { getItem: () => null });
});

describe("the groups", () => {
  const read = async (status: number) => {
    vi.stubGlobal("fetch", async () => Response.json({ code: "" }, { status }));
    useGroups();
    return (page.read as () => Promise<unknown>)();
  };

  it("are none for whom they are refused, and unknown after another failure", async () => {
    expect(await read(403)).toEqual([]);
    await expect(read(500)).rejects.toMatchObject({ status: 500 });
  });

  it("are read again once something else is refused", async () => {
    const client = createQueryClient();
    const isOld = async (status: number) => {
      client.setQueryData(["groups"], [{}]);
      const refuse = async () => {
        const { ApiError } = await import("../src/api/client.js");
        throw new ApiError(status, "");
      };
      await client.fetchQuery({ queryKey: ["lists"], queryFn: refuse }).catch(() => undefined);
      return client.getQueryState(["groups"])?.isInvalidated;
    };
    expect([await isOld(404), await isOld(403)]).toEqual([false, true]);
  });

  it("are forgotten when an invite is accepted, so the new one opens at once", () => {
    useAcceptInvite();
    (page.change as { onSuccess: (...given: unknown[]) => void }).onSuccess({}, {});
    expect(page.client.removeQueries).toHaveBeenCalledWith({ queryKey: ["groups"] });
  });
});

describe("a guest in no group", () => {
  const shell = (needsGroup: boolean) =>
    renderToStaticMarkup(createElement(() => Shell({ needsGroup }))).replace(/<nav.*/, "");

  it("is told so in place of a page that would show nothing", () => {
    const html = shell(true);
    expect(html).toContain(uk.home.noGroup);
    expect(html).toContain("link to /profile");
    expect(html).not.toContain("the page");
    expect(shell(false)).toContain("the page");
  });

  it.each([
    ["a guest in a group", { groups: [{}] }],
    ["an account in none", { me: { ...me, isGuest: false } }],
    ["a guest whose groups are not known", { groups: undefined }],
  ])("is not %s", (_name, more) => {
    Object.assign(page.reads, more);
    expect(shell(true)).toContain("the page");
  });

  it("has no form in the profile that could not be saved", () => {
    const profile = () => renderToStaticMarkup(createElement(ProfileScreen));
    expect(profile()).not.toContain(uk.profile.nameAndPhoto);
    expect(profile()).toContain(uk.account.createOne);
    expect(profile()).toContain(uk.account.delete);
    page.reads.groups = [{}];
    expect(profile()).toContain(uk.profile.nameAndPhoto);
  });

  it("chooses a language for this browser alone, which the API would refuse (#25)", () => {
    const choose = () => {
      page.mutate.mockClear();
      renderToStaticMarkup(createElement(Language));
      page.choose?.("uk");
      return page.mutate.mock.calls;
    };
    expect(choose()).toEqual([]);
    page.reads.groups = [{}];
    expect(choose()).toEqual([[{ locale: "uk" }]]);
  });
});
