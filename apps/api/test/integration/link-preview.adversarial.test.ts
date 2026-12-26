import http from "node:http";
import type { AddressInfo } from "node:net";
import { Logger } from "@nestjs/common";
import { linkPreviewSchema } from "@present/contracts";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { NETWORK, type Network } from "../../src/modules/link-preview/page-reader.js";
import { startApi, type Person } from "./api-app.js";

// The whole route with a page behind it. The way out of the API is replaced by one that ends at a
// server of this test, so nothing leaves this machine; everything else is the real thing.

const site = "93.184.216.34";
const mark = "fr030-mark";
const cup = `<meta property="og:title" content="Чашка ${mark}">
  <meta property="og:image" content="/cup.jpg">
  <meta property="product:price:amount" content="650.00">
  <meta property="product:price:currency" content="UAH">`;

let api: Awaited<ReturnType<typeof startApi>>;
let base: string;
let shop: http.Server;
let page: http.RequestListener;
let resolve: Network["resolve"];
const seen: http.IncomingMessage[] = [];

beforeAll(async () => {
  api = await startApi();
  base = await api.app.getUrl();
  shop = http.createServer((request, response) => {
    seen.push(request);
    page(request, response);
  });
  await new Promise<void>((done) => shop.listen(0, "127.0.0.1", done));
  const { port } = shop.address() as AddressInfo;
  const network = api.app.get<Network>(NETWORK, { strict: false });
  network.resolve = (host) => resolve(host);
  network.request = (_secure, options) => http.request({ ...options, host: "127.0.0.1", port });
}, 60_000);
beforeEach(() => {
  page = (_request, response) => response.setHeader("content-type", "text/html").end(cup);
  resolve = async () => [{ address: site }];
  seen.length = 0;
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  shop?.closeAllConnections();
  shop?.close();
  await api?.stop();
});

const ask = (who: Person | undefined, url: unknown = "https://shop.test/cup") =>
  api.call("POST", "link-preview", who, { url });
const unavailable = { code: "PREVIEW_UNAVAILABLE", message: "This page cannot be read" };
const says = (html: string, type = "text/html", status = 200): http.RequestListener => {
  return (_request, response) => response.writeHead(status, { "content-type": type }).end(html);
};

describe("POST /link-preview with a page behind it", () => {
  it("gives what the page says, in the shape of the contract and not to be stored", async () => {
    const { status, body, headers } = await ask(await api.person("Оля"));
    expect(status).toBe(200);
    expect(linkPreviewSchema.parse(body)).toEqual({
      title: `Чашка ${mark}`,
      imageUrl: "https://shop.test/cup.jpg",
      price: { minor: 65000, currency: "UAH" },
    });
    expect(headers["cache-control"]).toBe("no-store");
  });

  it("sends nothing of the person to the shop", async () => {
    const who = await api.person("Оля Коваль");
    const response = await fetch(`${base}/api/link-preview`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${who.token}`,
        "content-type": "application/json",
        cookie: "session=1",
        referer: "https://present.test/lists/1",
        "user-agent": "their own browser",
        "x-forwarded-for": "198.51.100.7",
      },
      body: JSON.stringify({ url: "https://shop.test/cup?id=1" }),
    });
    expect(response.status).toBe(200);
    expect(seen).toHaveLength(1);
    const [{ headers, method, url } = {} as http.IncomingMessage] = seen;
    expect([method, url]).toEqual(["GET", "/cup?id=1"]);
    expect(Object.keys(headers).toSorted()).toEqual([
      "accept",
      "accept-encoding",
      "accept-language",
      "connection",
      "host",
      "user-agent",
    ]);
    expect(JSON.stringify(headers)).not.toMatch(/their own|198\.51|present\.test|session/);
    expect(JSON.stringify(headers)).not.toContain(who.id);
  });

  it("keeps no trace of the link or of the page, in the database or in a log", async () => {
    const logged: string[] = [];
    const keep = (...parts: unknown[]) => void logged.push(parts.map(String).join(" "));
    for (const level of ["log", "error", "warn", "debug", "verbose"] as const) {
      vi.spyOn(Logger.prototype, level).mockImplementation(keep);
      vi.spyOn(Logger, level).mockImplementation(keep);
    }
    for (const level of ["log", "error", "warn", "info", "debug"] as const) {
      vi.spyOn(console, level).mockImplementation(keep);
    }
    const who = await api.person("Оля");
    expect((await ask(who, `https://shop.test/${mark}`)).status).toBe(200);
    page = says("", "text/html", 500);
    expect((await ask(who, `https://shop.test/${mark}`)).status).toBe(422);
    expect((await ask(who, `http://127.0.0.1/${mark}`)).status).toBe(422);
    expect(logged.join("\n")).not.toContain(mark);

    const tables = await api.sql`select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'`;
    expect(tables.length).toBeGreaterThan(10);
    for (const { table_name: name } of tables) {
      const rows = await api.sql`select t::text as row from ${api.sql(name)} t
        where t::text like ${`%${mark}%`}`;
      expect(rows, name).toHaveLength(0);
    }
  });

  it("answers every failure with the same bytes", async () => {
    const who = await api.person("Оля");
    const failures: [string, string, () => void][] = [
      ["refused", "http://10.0.0.1/", () => undefined],
      ["refused port", "http://shop.test:6379/", () => undefined],
      ["inside", "http://inside.test/", () => (resolve = async () => [{ address: "10.0.0.1" }])],
      ["no such name", "http://lost.test/", () => (resolve = () => Promise.reject(new Error("x")))],
      ["not found", "http://shop.test/", () => (page = says(cup, "text/html", 404))],
      ["no page", "http://shop.test/", () => (page = says("{}", "application/json"))],
      ["nothing said", "http://shop.test/", () => (page = says("<p>Чашка"))],
      ["broken", "http://shop.test/", () => (page = (request) => request.socket.destroy())],
      [
        "leads inside",
        "http://shop.test/",
        () =>
          (page = (_request, response) =>
            response.writeHead(302, { location: "http://127.0.0.1/" }).end()),
      ],
    ];
    const answers: Record<string, unknown> = {};
    for (const [name, url, prepare] of failures) {
      resolve = async () => [{ address: site }];
      prepare();
      const { status, body, headers } = await ask(who, url);
      answers[name] = { status, body, headers: { ...headers, date: "" } };
    }
    const [first] = Object.values(answers);
    expect(first).toMatchObject({ status: 422, body: unavailable });
    for (const [name, answer] of Object.entries(answers)) expect(answer, name).toEqual(first);
  });

  it("answers a page made to break it in the same way, and not with an error of its own", async () => {
    const who = await api.person("Оля");
    page = says('<script type="application/ld+json">{"@type":{"toString":1}}</script>');
    const { status, body } = await ask(who);
    expect([status, body]).toEqual([422, unavailable]);
  });

  it("holds up nobody while a shop takes its time", async () => {
    const [who, friend] = [await api.person("Оля"), await api.person("Андрій")];
    let answer = () => {};
    page = (_request, response) => {
      answer = () => says(cup)(_request, response);
    };
    const slow = ask(who);
    await vi.waitFor(() => expect(seen).toHaveLength(1));
    // the API has one connection to the database, and it is not kept meanwhile
    const start = Date.now();
    expect((await api.call("GET", "wishlists", friend)).status).toBe(200);
    expect((await api.call("GET", "me", who)).status).toBe(200);
    expect(Date.now() - start).toBeLessThan(1000);
    answer();
    expect((await slow).status).toBe(200);
  });
});

describe("who may ask, and how often", () => {
  it("a guest is told no before anything is read, counted or looked up", async () => {
    const guest = await api.person("Дід", { guest: true });
    const looked = vi.fn(async () => [{ address: site }]);
    resolve = looked;
    for (const url of ["https://shop.test/", "not a link", 7, null]) {
      expect((await ask(guest, url)).status).toBe(403);
    }
    expect((await ask(undefined)).status).toBe(401);
    expect((await ask({ id: guest.id, token: "x.y.z" })).status).toBe(401);
    expect(looked).not.toHaveBeenCalled();
    const counted = await api.sql`select 1 from rate_limits where key like ${`%${guest.id}`}`;
    expect(counted).toHaveLength(0);
    // with an account they may
    expect((await ask(await api.upgraded(guest))).status).toBe(200);
  });

  it("somebody whose account is gone may not", async () => {
    const who = await api.person("Оля");
    expect((await api.call("DELETE", "me", who)).status).toBeLessThan(300);
    expect((await ask(who)).status).toBe(401);
    expect(seen).toHaveLength(0);
  });

  it.each([
    [null],
    [""],
    ["shop.test/cup"],
    ["javascript:alert(1)"],
    ["file:///etc/passwd"],
    ["http://"],
    [["http://shop.test/"]],
    [{ href: "http://shop.test/" }],
    [`http://shop.test/${"a".repeat(3000)}`],
  ])("%j is not a link at all", async (url) => {
    expect((await ask(await api.person("Оля"), url)).status).toBe(400);
    expect(seen).toHaveLength(0);
  });

  it("twenty at once through several servers, and no request more leaves", async () => {
    const who = await api.person("Оля");
    const servers = await api.instances(3);
    const tenMinutes = 10 * 60 * 1000;
    // not at the moment when one ten minutes end and the next begin
    const left = tenMinutes - (Date.now() % tenMinutes);
    if (left < 3000) await new Promise((done) => setTimeout(done, left));
    // the others have the real way out, so theirs is an address that is refused
    const url = "http://127.0.0.1/";
    const answers = await Promise.all(
      servers.flatMap((call) =>
        Array.from({ length: 15 }, () => call("POST", "link-preview", who, { url })),
      ),
    );
    const count = (status: number) => answers.filter((answer) => answer.status === status).length;
    expect([count(422), count(429)]).toEqual([20, 25]);
    // over the limit nothing is looked up, whatever the link is
    const looked = vi.fn(async () => [{ address: site }]);
    resolve = looked;
    const refused = await ask(who);
    expect([refused.status, refused.body.code]).toEqual([429, "RATE_LIMITED"]);
    expect([looked.mock.calls.length, seen.length]).toEqual([0, 0]);
  }, 20_000);
});
