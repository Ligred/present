import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";
import { GuestEntry } from "../src/features/invite/guest-entry.js";

const page = vi.hoisted(() => ({
  kept: [] as unknown[],
  next: 0,
  onToken: undefined as ((token: string) => void) | undefined,
  signInAnonymously: vi.fn(),
  join: vi.fn(),
}));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => {
    const index = page.next++;
    if (!(index in page.kept)) page.kept[index] = initial;
    return [page.kept[index], (next: unknown) => void (page.kept[index] = next)];
  },
}));
vi.mock("../src/auth/supabase.js", () => ({
  supabase: { auth: { signInAnonymously: page.signInAnonymously } },
}));
vi.mock("../src/auth/use-session.js", () => ({ useSession: () => false }));
vi.mock("../src/features/invite/use-join.js", () => ({
  useJoin: () => ({ join: page.join, busy: false, error: null }),
}));
vi.mock("../src/features/auth/captcha.js", () => ({
  Captcha: ({ onToken }: { onToken: (token: string) => void }) => {
    page.onToken = onToken;
    return null;
  },
}));

let form: ReactElement<{ onSubmit: (event: object) => Promise<void> }>;
/** The form as it is after everything that was set until now. */
const show = () =>
  renderToStaticMarkup(
    createElement(() => {
      page.next = 0;
      return (form = GuestEntry({ token: "invite" }) as typeof form);
    }),
  );
const submit = () => form.props.onSubmit({ preventDefault: () => undefined });
const disabledButton = /<button[^>]* disabled=""/;

it("a second tap while a guest is being let in does nothing (#40)", async () => {
  show();
  page.onToken?.("token");
  expect(show()).not.toMatch(disabledButton);
  page.signInAnonymously.mockResolvedValue({ error: null });

  const first = submit();
  expect(show()).toMatch(disabledButton);
  await Promise.all([first, submit()]);
  expect(page.signInAnonymously).toHaveBeenCalledOnce();
  expect(page.join).toHaveBeenCalledOnce();
});
