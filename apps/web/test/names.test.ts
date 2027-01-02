import type { Me } from "@present/contracts";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { NameNotice } from "../src/features/account/notices.js";
import { StepFields } from "../src/features/auth/step-fields.js";
import { GroupForm } from "../src/features/groups/group-form.js";
import { GuestEntry } from "../src/features/invite/guest-entry.js";
import { Account } from "../src/features/profile/account.js";

const reads = vi.hoisted(() => ({ me: undefined as unknown }));

vi.mock("../src/api/me.js", () => ({
  useMe: () => ({ data: reads.me }),
  useUpdateMe: () => ({}),
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
vi.mock("../src/auth/use-session.js", () => ({ useSession: () => true }));
vi.mock("../src/features/invite/use-join.js", () => ({ useJoin: () => ({ error: null }) }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  Link: ({ to }: { to: string }) => to,
}));

const me = { id: "olya", displayName: "", isGuest: false } as Me;
const nothing = () => undefined;
const values = { name: "", email: "", password: "", code: "" };

describe("a name of only spaces (#38)", () => {
  it.each<[string, ReactElement]>([
    [
      "registering",
      createElement(StepFields, {
        step: "register",
        values,
        onChange: nothing,
        askPassword: false,
      }),
    ],
    ["joining as a guest", createElement(GuestEntry, { token: "t" })],
    [
      "a group",
      createElement(GroupForm, {
        initial: { name: "", emoji: "" },
        submit: "ok",
        busy: false,
        onSubmit: nothing,
      }),
    ],
    ["the profile", createElement(Account, { me, onSaved: nothing })],
  ])("does not pass the form: %s", (_name, form) => {
    const pattern = /<input[^>]*? pattern="([^"]*)"/.exec(renderToStaticMarkup(form))?.[1];
    const isValid = (name: string) => new RegExp(`^(?:${pattern})$`, "v").test(name);
    expect([isValid("   "), isValid(" Оля ")]).toEqual([false, true]);
  });
});

it("an account without a name is led to the profile, and nobody else is (#38)", () => {
  const notice = (data?: Partial<Me>) => {
    reads.me = data && { ...me, ...data };
    return renderToStaticMarkup(createElement(NameNotice));
  };
  expect(notice({})).toContain("/profile");
  for (const other of [undefined, { displayName: "Оля" }, { isGuest: true }]) {
    expect(notice(other)).toBe("");
  }
});
