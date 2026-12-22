import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { AuthAdmin } from "../src/modules/account/auth-admin.js";

const env = { SUPABASE_URL: "http://auth.test/", SUPABASE_SECRET_KEY: "sb_secret_test" };
const answer = (status: number, body: unknown = {}) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("the auth server's admin calls", () => {
  it("deletes a user with the server key, and takes a missing one as done", async () => {
    const request = answer(404);
    vi.stubGlobal("fetch", request);

    await new AuthAdmin(env).deleteUser("u1");

    expect(request).toHaveBeenCalledWith("http://auth.test/auth/v1/admin/users/u1", {
      method: "DELETE",
      headers: { apikey: "sb_secret_test", authorization: "Bearer sb_secret_test" },
    });
  });

  it("fails on any other refusal", async () => {
    vi.stubGlobal("fetch", answer(500));

    await expect(new AuthAdmin(env).deleteUser("u1")).rejects.toThrow("500");
  });

  it("lists anonymous users across pages", async () => {
    const user = (id: string, anonymous: boolean) => ({
      id,
      is_anonymous: anonymous,
      created_at: "2026-01-01T00:00:00Z",
    });
    const full = Array.from({ length: 200 }, (_, index) => user(`a${index}`, index === 0));
    let page = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ users: page++ === 0 ? full : [user("b", true)] })),
    );

    const found = await new AuthAdmin(env).anonymousUsers();

    expect(found.map((entry) => entry.id)).toEqual(["a0", "b"]);
  });

  it("says it cannot work without the key", () => {
    expect(() => new AuthAdmin({ SUPABASE_URL: "http://auth.test" }).ensureConfigured()).toThrow();
  });
});
