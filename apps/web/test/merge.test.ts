import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ApiError } from "../src/api/client.js";
import { forgetGuest, rememberGuest, usePendingMerge } from "../src/features/account/merge.js";
import { useUpgrade } from "../src/features/account/use-upgrade.js";
import { leaveForGoogle } from "../src/features/auth/google.js";

// US8.6: a guest moves into an account. The remembered token is the only way back to what the
// guest had, so it may go only when the move is over.

const page = vi.hoisted(() => ({
  me: undefined as { id: string; isGuest: boolean } | undefined,
  merge: undefined as { queryFn: () => Promise<unknown>; enabled: boolean } | undefined,
  client: { invalidateQueries: vi.fn(), resetQueries: vi.fn() },
}));
const auth = vi.hoisted(() => ({
  refreshSession: vi.fn(),
  signInWithPassword: vi.fn(),
  signInWithOAuth: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [
    typeof initial === "function" ? initial() : initial === "email" ? "exists" : initial,
    () => undefined,
  ],
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => page.client,
  useQuery: (options: NonNullable<typeof page.merge> & { queryKey: unknown[] }) => {
    if (options.queryKey[0] === "merge") page.merge = options;
    return { data: page.me, error: null };
  },
}));
vi.mock("../src/auth/supabase.js", () => ({
  supabase: { auth },
  readSession: async () => ({ access_token: "of-the-account" }),
}));

const account = { id: "andrii", isGuest: false };
const ok = { data: {}, error: null };
const noAnswer = new TypeError("Failed to fetch");
const answers = vi.fn<(path: string, init: RequestInit) => Promise<Response>>();
const answer = (status: number, code = "") =>
  answers.mockResolvedValueOnce(
    status === 204 ? new Response(null, { status }) : Response.json({ code }, { status }),
  );

/** What the shell does when it is drawn, also right after a reload: everything is read anew. */
const open = () => {
  usePendingMerge();
  return page.merge as NonNullable<typeof page.merge>;
};
const isWaiting = () => open().enabled;
const move = () =>
  open()
    .queryFn()
    .then(
      () => "moved",
      (error: unknown) => error,
    );

beforeEach(async () => {
  const stored = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (name: string) => stored.get(name) ?? null,
    setItem: (name: string, value: string) => void stored.set(name, value),
    removeItem: (name: string) => void stored.delete(name),
  });
  vi.stubGlobal("window", { location: { origin: "http://localhost" } });
  answers.mockReset();
  vi.stubGlobal("fetch", answers);
  for (const mock of [...Object.values(auth), ...Object.values(page.client)])
    mock.mockReset().mockResolvedValue(ok);
  auth.refreshSession.mockResolvedValue({
    data: { session: { access_token: "of-the-guest" } },
    error: null,
  });
  page.me = account;
});

describe("moving a guest", () => {
  beforeEach(async () => {
    await rememberGuest();
  });

  it.each([
    ["the lists do not fit", () => answer(409, "LIST_LIMIT"), { code: "LIST_LIMIT" }],
    ["the groups do not fit", () => answer(409, "GROUP_LIMIT"), { code: "GROUP_LIMIT" }],
    ["there were too many tries", () => answer(429, "RATE_LIMITED"), { status: 429 }],
    ["the database sleeps", () => answer(503, "DATABASE_UNAVAILABLE"), { status: 503 }],
    ["the server fails", () => answer(500), { status: 500 }],
    ["the gateway gave up", () => answer(504), { status: 504 }],
    ["there is no connection", () => answers.mockRejectedValueOnce(noAnswer), noAnswer],
  ])("can be tried again when %s, also after a reload", async (_name, fail, error) => {
    fail();
    expect(await move()).toMatchObject(error);
    expect(isWaiting()).toBe(true);

    answer(204);
    expect(await move()).toBe("moved");
    expect(answers.mock.calls.map(([path, { body }]) => [path, body])).toEqual(
      Array(2).fill(["/api/me/merge-guest", '{"guestToken":"of-the-guest"}']),
    );
    expect(isWaiting()).toBe(false);
    expect(sessionStorage.getItem("present.merge")).toBeNull();
    expect(page.client.invalidateQueries).toHaveBeenCalledOnce();
  });

  it.each([400, 403])("is over after %s, and the screens are read again", async (status) => {
    answer(status);
    expect(await move()).toBeInstanceOf(ApiError);
    expect(isWaiting()).toBe(false);
    // the answer to an earlier try may have been lost
    expect(page.client.invalidateQueries).toHaveBeenCalledOnce();
  });

  it("is not for somebody else who signs in here later", async () => {
    answer(409, "LIST_LIMIT");
    await move();
    page.me = { id: "olya", isGuest: false };
    expect(isWaiting()).toBe(false);
    expect(await move()).toBe("moved");
    expect(answers).toHaveBeenCalledOnce();
    page.me = account;
    expect(isWaiting()).toBe(true);
  });

  it("waits for the account, and ends with a deliberate sign-out", () => {
    page.me = { id: "guest", isGuest: true };
    expect(isWaiting()).toBe(false);
    page.me = account;
    forgetGuest();
    expect(isWaiting()).toBe(false);
  });
});

describe("a guest who cannot be remembered", () => {
  it("does not sign in, by password or with Google", async () => {
    const error = { code: "over_request_rate_limit", status: 429 };
    auth.refreshSession.mockResolvedValue({ data: { session: null }, error });
    await useUpgrade().submit();
    expect(await leaveForGoogle("move")).toBe(error);
    expect(auth.refreshSession).toHaveBeenCalledTimes(2);
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
    expect(auth.signInWithOAuth).not.toHaveBeenCalled();

    auth.refreshSession.mockResolvedValue(ok);
    await useUpgrade().submit();
    expect(auth.signInWithPassword).toHaveBeenCalledOnce();
  });
});
