import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi } from "./api-app.js";

// What is read from a page, and which addresses are refused, is in test/link-preview.test.ts.
// Here every address is one that is refused, so nothing leaves this machine.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const url = "http://127.0.0.1/";

describe("POST /link-preview (FR-030)", () => {
  it("gives one answer for whatever cannot be read", async () => {
    const someone = await api.person("Оля");
    const answers = [];
    for (const each of [
      url,
      "http://169.254.169.254/latest",
      "http://shop.invalid/",
      "http://1.1.1.1:22/",
    ]) {
      const { status, body } = await api.call("POST", "link-preview", someone, { url: each });
      answers.push([status, body]);
    }
    const same = [422, { code: "PREVIEW_UNAVAILABLE", message: "This page cannot be read" }];
    expect(answers).toEqual([same, same, same, same]);
  });

  it("is closed to guests, in or out of a group, and to someone signed out (US8.4)", async () => {
    const owner = await api.person("Оля");
    const guest = await api.person("Дід", { guest: true });
    const alone = await api.person("Гість", { guest: true });
    const group = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${group.body.id}, ${guest.id}, 'member')`;
    const status = async (who?: typeof guest) =>
      (await api.call("POST", "link-preview", who, { url })).status;
    expect([await status(guest), await status(alone), await status()]).toEqual([403, 403, 401]);
  });

  it("refuses what is no web address, without counting it", async () => {
    const someone = await api.person("Оля");
    for (const body of [{}, { url: "cup" }, { url: "ftp://shop.test/" }, { url, more: 1 }]) {
      expect((await api.call("POST", "link-preview", someone, body)).status).toBe(400);
    }
    const counted = await api.sql`select 1 from rate_limits
      where key = ${`link-preview:${someone.id}`}`;
    expect(counted).toHaveLength(0);
  });

  it("answers 20 times in ten minutes, for each person", async () => {
    const [one, two] = [await api.person("Оля"), await api.person("Андрій")];
    const calls = await Promise.all(
      Array.from({ length: 25 }, () => api.call("POST", "link-preview", one, { url })),
    );
    // the window can turn while they run, but never lets more than two windows through
    const limited = calls.filter(({ status }) => status === 429);
    expect(limited).toHaveLength(5);
    expect(limited[0]?.body.code).toBe("RATE_LIMITED");
    expect((await api.call("POST", "link-preview", two, { url })).status).toBe(422);
  });
});
