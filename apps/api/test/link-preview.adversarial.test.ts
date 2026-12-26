import http, { type OutgoingHttpHeaders } from "node:http";
import type { RequestOptions } from "node:https";
import net, { type AddressInfo } from "node:net";
import { brotliCompressSync, deflateSync, gzipSync } from "node:zlib";
import { createItemSchema, linkPreviewSchema } from "@present/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { internet, PageReader, type Network } from "../src/modules/link-preview/page-reader.js";
import { productFacts } from "../src/modules/link-preview/product-facts.js";
import { isPublicAddress } from "../src/modules/link-preview/public-address.js";

// FR-030 clause by clause, where link-preview.test does not look. Nothing leaves this machine:
// names are made up, and every request ends at a server of the test.

const site = "93.184.216.34";
const other = "151.101.1.1";
const megabyte = 1024 * 1024;
const cup = "<title>Чашка</title>";

const open: net.Server[] = [];
const sockets = new Set<net.Socket>();
const unhandled: unknown[] = [];
const keep = (error: unknown) => void unhandled.push(error);

beforeEach(() => {
  process.on("unhandledRejection", keep);
  process.on("uncaughtExceptionMonitor", keep);
});
afterEach(async () => {
  vi.restoreAllMocks();
  for (const socket of sockets) socket.destroy();
  for (const server of open.splice(0)) server.close();
  // an error that nobody waits for shows only after the turn it was made in
  await new Promise((resolve) => setTimeout(resolve, 5));
  process.off("unhandledRejection", keep);
  process.off("uncaughtExceptionMonitor", keep);
  expect(unhandled.splice(0)).toEqual([]);
});

type Hosts = Record<string, string[] | ((call: number) => string[] | Promise<string[]>)>;

/** The real reader in an internet that is one server here; what it asked for is kept. */
async function world(
  answer: http.RequestListener | ((socket: net.Socket) => void),
  hosts: Hosts = {},
  { raw = false } = {},
) {
  const known: Hosts = { "shop.test": [site], "other.test": [other], ...hosts };
  const server = raw
    ? net.createServer(answer as (socket: net.Socket) => void)
    : http.createServer(answer as http.RequestListener);
  open.push(server);
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined).on("close", () => sockets.delete(socket));
    // a socket that nobody reads does not notice that the other side is gone
    if (raw) socket.resume();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const names: string[] = [];
  const asked: (RequestOptions & { secure: boolean })[] = [];
  const network: Network = {
    async resolve(host) {
      names.push(host);
      const found = known[host];
      if (!found) throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
      const calls = names.filter((name) => name === host).length;
      const addresses = typeof found === "function" ? await found(calls) : found;
      return addresses.map((address) => ({ address }));
    },
    request(secure, options) {
      asked.push({ ...options, secure });
      return http.request({ ...options, host: "127.0.0.1", port });
    },
  };
  const read = (url: string) => new PageReader(network).read(url);
  return { server, names, asked, read, hosts: () => asked.map(({ host }) => host) };
}

const send =
  (headers: OutgoingHttpHeaders, body: string | Buffer, status = 200): http.RequestListener =>
  (_request, response) =>
    response.writeHead(status, headers).end(body);
const html = send({ "content-type": "text/html" }, cup);
/** Redirects from the paths that are named; any other path is a page. */
const leads =
  (to: Record<string, string>, status = 302): http.RequestListener =>
  (request, response) => {
    const location = to[request.url ?? ""];
    if (location === undefined) return html(request, response);
    return response.writeHead(status, { location }).end();
  };

/** Five seconds go by in a tenth of the time; returns what the reader asked for. */
function hurry() {
  const real = AbortSignal.timeout.bind(AbortSignal);
  return vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => real(ms / 10));
}
const allClosed = () => vi.waitFor(() => expect(sockets.size).toBe(0), 1000);

const numberOf = (address: string) =>
  address.split(".").reduce((sum, part) => sum * 256 + Number(part), 0);
const addressOf = (value: number) =>
  [24, 16, 8, 0].map((shift) => Math.floor(value / 2 ** shift) % 256).join(".");
const hexOf = (address: string, flip = 0) => {
  const [a = 0, b = 0, c = 0, d = 0] = address.split(".").map((part) => Number(part) ^ flip);
  return `${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
};

describe("which addresses are inside", () => {
  // RFC 6890 and the registry of IANA, written down here once more and not taken from the code
  it.each([
    ["this network", "0.0.0.0/8"],
    ["private", "10.0.0.0/8"],
    ["carrier-grade NAT", "100.64.0.0/10"],
    ["loopback", "127.0.0.0/8"],
    ["link-local and metadata", "169.254.0.0/16"],
    ["private", "172.16.0.0/12"],
    ["protocol assignments", "192.0.0.0/24"],
    ["documentation 1", "192.0.2.0/24"],
    ["private", "192.168.0.0/16"],
    ["benchmarking", "198.18.0.0/15"],
    ["documentation 2", "198.51.100.0/24"],
    ["documentation 3", "203.0.113.0/24"],
    ["multicast", "224.0.0.0/4"],
    ["reserved and broadcast", "240.0.0.0/4"],
  ])("%s %s from its first to its last address, and no further", (_name, range) => {
    const [start = "", prefix = ""] = range.split("/");
    const first = numberOf(start);
    const last = first + 2 ** (32 - Number(prefix)) - 1;
    const middle = Math.floor((first + last) / 2);
    expect([first, middle, last].map(addressOf).filter(isPublicAddress)).toEqual([]);
    // the ones beside it are public, unless they belong to the next range or to no address
    const inside = new Set(["223.255.255.255", "239.255.255.255", "240.0.0.0"]);
    for (const next of [first - 1, last + 1]) {
      if (next < 0 || next >= 2 ** 32 || inside.has(addressOf(next))) continue;
      expect([addressOf(next), isPublicAddress(addressOf(next))]).toEqual([addressOf(next), true]);
    }
  });

  it.each(["127.0.0.1", "10.0.0.1", "169.254.169.254", "192.168.1.1", "100.64.0.1", "8.8.8.8"])(
    "every IPv6 address that carries %s",
    (address) => {
      const hex = hexOf(address);
      const forms = {
        mapped: `::ffff:${address}`,
        "mapped, in hex": `::ffff:${hex}`,
        "mapped, written out": `0:0:0:0:0:FFFF:${hex.toUpperCase()}`,
        compatible: `::${address}`,
        "compatible, in hex": `::${hex}`,
        translated: `::ffff:0:${address}`,
        NAT64: `64:ff9b::${address}`,
        "NAT64, in hex": `64:FF9B::${hex}`,
        "NAT64 of a network": `64:ff9b:1::${address}`,
        "6to4": `2002:${hex}::1`,
        "Teredo server": `2001:0:${hex}::`,
        "Teredo client": `2001::${hexOf(address, 0xff)}`,
      };
      expect(Object.entries(forms).filter(([, form]) => isPublicAddress(form))).toEqual([]);
    },
  );

  it("every other kind of IPv6 that is not global, to the edge", () => {
    const top = ":ffff".repeat(6);
    const inside = [
      "::",
      "::1",
      "0000:0000:0000:0000:0000:0000:0000:0001",
      "100::",
      "100:0:0:1::1",
      `1fff${top}:ffff`,
      "4000::",
      "5f00::1",
      "fc00::",
      `fd99${top}:ffff`,
      "FD00:EC2::254",
      "fe80::",
      `febf${top}:ffff`,
      "fec0::1",
      "ff00::",
      "ff02::1",
      "ff0e::1",
      "2001::",
      "2001:1::1",
      "2001:2::1",
      "2001:10::1",
      "2001:20::1",
      "2001:1ff:ffff::1",
      "2001:db8::",
      "2001:db8:ffff::1",
      "2002::",
      `2002${top}:ffff`,
      "3fff::",
      "3fff:fff::1",
    ];
    expect(inside.filter(isPublicAddress)).toEqual([]);
    const outside = [
      "2001:200::1",
      "2001:db7::1",
      "2001:db9::1",
      "2001:4860:4860::8888",
      "2003::1",
    ];
    expect(outside.filter((address) => !isPublicAddress(address))).toEqual([]);
  });

  it("any address with a zone, also a public one, and any text that is not quite one", () => {
    const odd = [
      "2606:4700::1111%eth0",
      "2606:4700::1111%25eth0",
      "[2606:4700::1111]",
      "2606:4700::1111/64",
      ` ${site}`,
      `${site}\n`,
      `${site}.`,
      `${site}:80`,
      "093.184.216.34",
      "93.184.216",
      "1572395042",
      "0x5db8d822",
      "93.184.216.256",
      "２.2.2.2",
    ];
    expect(odd.filter(isPublicAddress)).toEqual([]);
  });
});

describe("how a host can be spelled", () => {
  it.each([
    "http://2130706433/",
    "http://017700000001/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://0x7f.0x0.0x0.0x1/",
    "http://127.1/",
    "http://127.0.1/",
    "http://127.0.0.1./",
    "http://0/",
    "http://0.0.0.0/",
    "http://4294967295/",
    "https://2852039166/",
    "http://169.254.43518/latest/",
    "http://%31%32%37.0.0.1/",
    "http://１２７.0.0.1/",
    "http://①②⑦.⓪.⓪.①/",
    "http://127。0。0。1/",
    "http:127.0.0.1/",
    String.raw`http:\\127.0.0.1\x`,
    "http://shop.test@127.0.0.1/",
    "http://[::1]/",
    "http://[0:0:0:0:0:0:0:1]/",
    "http://[::]/",
    "http://[::127.0.0.1]/",
    "http://[::ffff:10.0.0.1]/",
    "http://[::FFFF:0a00:0001]/",
    "http://[64:ff9b::a9fe:a9fe]/",
    "http://[2002:7f00:1::]/",
    "http://[fd00:ec2::254]/",
    "http://[fe80::1]/",
    "http://[fe80::1%25eth0]/",
    "http://[ff02::1]/",
  ])("%s is judged as an address, without asking for a name", async (url) => {
    const { names, asked, read } = await world(html);
    expect(await read(url)).toBeNull();
    expect([names, asked]).toEqual([[], []]);
  });

  it.each([
    "http://localhost/",
    "http://LOCALHOST./",
    "http://metadata.google.internal/computeMetadata/v1/",
    "https://xn--80a.test/",
    "http://ї.test/",
    "http://shop.test:0/",
    "http://shop.test:8443/",
    "http://shop.test:65535/",
    "https://shop.test:5432/",
    "https://user@shop.test/",
    "https://:secret@shop.test/",
    "javascript:alert(1)",
    "data:text/html,<title>x</title>",
    "ws://shop.test/",
    "blob:http://shop.test/1",
    "http://",
    "",
  ])("%s is never connected to", async (url) => {
    const { asked, read } = await world(html, {
      localhost: ["127.0.0.1", "::1"],
      "localhost.": ["127.0.0.1"],
      "metadata.google.internal": ["169.254.169.254"],
      "xn--80a.test": ["10.0.0.1"],
      "xn--81a.test": ["10.0.0.1"],
      "xn--a1a.test": ["10.0.0.1"],
    });
    expect(await read(url)).toBeNull();
    expect(asked).toEqual([]);
  });

  it("goes to port 80 or 443 and to no other, by either scheme", async () => {
    const { asked, read } = await world(html);
    const urls = [
      "HTTP://SHOP.TEST",
      "http://shop.test:80/",
      "https://shop.test/",
      "https://shop.test:443/",
      "http://shop.test:443/",
      "https://shop.test:80/",
    ];
    for (const url of urls) expect(await read(url)).not.toBeNull();
    expect(asked.map(({ secure, port }) => [secure, Number(port)])).toEqual([
      [false, 80],
      [false, 80],
      [true, 443],
      [true, 443],
      [false, 443],
      [true, 80],
    ]);
  });

  it("asks for an international name in its ASCII form, and names that one to the shop", async () => {
    const { asked, names, read } = await world(html, { "xn--80a0bk1a.test": [site] });
    await read("https://ЧАШКА.test/");
    const [name = ""] = names;
    expect(name).toMatch(/^xn--[\da-z]+\.test$/);
    const { read: again, asked: then } = await world(html, { [name]: [site] });
    expect(await again("https://ЧАШКА.test/")).not.toBeNull();
    expect(then[0]).toMatchObject({ host: site, servername: name, headers: { host: name } });
    expect(asked.length).toBeLessThan(2);
  });
});

describe("names and connections", () => {
  const inside = ["127.0.0.1", "10.1.1.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1"];
  const strange = ["::ffff:10.0.0.1", "64:ff9b::7f00:1", "fe80::1%eth0", "", "127.1", "localhost"];

  it.each([...inside, ...strange])(
    "a name with %j among its addresses is refused, wherever it stands",
    async (bad) => {
      const good = [site, other, "2606:4700::1111"];
      const { asked, read } = await world(html, {
        "first.test": [bad, ...good],
        "middle.test": [site, bad, other],
        "last.test": [...good, bad],
      });
      for (const name of ["first", "middle", "last"]) {
        expect(await read(`http://${name}.test/`)).toBeNull();
      }
      expect(asked).toEqual([]);
    },
  );

  it("connects to an IPv6 address when a shop has no other", async () => {
    const { asked, read } = await world(html, { "six.test": ["2606:4700::1111"] });
    expect(await read("https://six.test/")).not.toBeNull();
    expect(asked[0]).toMatchObject({ host: "2606:4700::1111", servername: "six.test" });
  });

  it("judges a name anew when a redirect comes back to it", async () => {
    const { hosts, names, read } = await world(leads({ "/": "http://shop.test/again" }), {
      "shop.test": (call) => (call === 1 ? [site] : ["127.0.0.1"]),
    });
    expect(await read("http://shop.test/")).toBeNull();
    expect([names, hosts()]).toEqual([["shop.test", "shop.test"], [site]]);
  });

  it("hands over an address and nothing that could look a name up or trust less", async () => {
    const { asked, read } = await world(html);
    await read("https://shop.test/");
    const [options = { secure: false }] = asked;
    expect(net.isIP(String(options.host))).toBe(4);
    // `agent: false` is a connection of its own: a shared one could lead elsewhere
    expect(options.agent).toBe(false);
    for (const name of ["hostname", "lookup", "socketPath", "rejectUnauthorized", "auth"]) {
      expect(options).not.toHaveProperty(name);
    }
    expect(options.checkServerIdentity).toBeUndefined();
    expect(options.method ?? "GET").toBe("GET");
  });

  it("refuses this machine by its name with the real resolver, too", async () => {
    const calls = [vi.spyOn(http, "request")];
    expect(await new PageReader(internet()).read("http://localhost/")).toBeNull();
    expect(calls.map(({ mock }) => mock.calls.length)).toEqual([0]);
  });
});

describe("what is sent out", () => {
  it("is the same few headers at every step: no cookies, no referrer, nobody’s name", async () => {
    const seen: http.IncomingHttpHeaders[] = [];
    const { read } = await world((request, response) => {
      seen.push(request.headers);
      response.setHeader("set-cookie", "id=1; Path=/");
      response.setHeader("www-authenticate", "Basic");
      leads({ "/a?q=1": "/b", "/b": "http://other.test/c" })(request, response);
    });
    expect((await read("http://shop.test/a?q=1#me"))?.url.href).toBe("http://other.test/c");
    const always = {
      accept: "text/html,application/xhtml+xml",
      "accept-encoding": "gzip, br",
      "accept-language": "uk,en;q=0.8",
      connection: "close",
      "user-agent": expect.stringContaining("link preview"),
    };
    expect(seen).toEqual([
      { ...always, host: "shop.test" },
      { ...always, host: "shop.test" },
      { ...always, host: "other.test" },
    ]);
  });

  it("cannot be widened by an address with line breaks in it", async () => {
    const lines: string[] = [];
    const { read } = await world((request, response) => {
      lines.push(request.url ?? "", ...request.rawHeaders);
      html(request, response);
    });
    await read("http://shop.test/a\r\nX-Evil: 1\r\n\r\nGET /b?c=%0d%0aX-Evil: 1");
    expect(lines.join("\n")).not.toMatch(/^X-Evil/im);
    expect(lines).not.toHaveLength(0);
  });
});

describe("redirects", () => {
  it.each([301, 302, 303, 307, 308])("%s is followed", async (status) => {
    const { read } = await world(leads({ "/": "/cup" }, status));
    expect((await read("http://shop.test/"))?.url.href).toBe("http://shop.test/cup");
  });

  it.each([200, 201, 300, 304, 305, 306, 399, 401])("%s with an address is not", async (status) => {
    const { asked, read } = await world((_request, response) =>
      response.writeHead(status, { location: "http://other.test/" }).end(),
    );
    expect(await read("http://shop.test/")).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it.each([
    ["to itself", { "/": "/" }],
    ["between two pages", { "/": "/b", "/b": "/" }],
    ["between two shops", { "/": "http://other.test/b", "/b": "http://shop.test/" }],
  ])("a loop %s ends after three", async (_name, to) => {
    const { asked, read } = await world(leads(to as Record<string, string>));
    expect(await read("http://shop.test/")).toBeNull();
    expect(asked).toHaveLength(4);
  });

  it.each([
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://[::ffff:169.254.169.254]/",
    "//inside.test/",
    "http://half.test/",
    "http://shop.test:22/",
    "https://user:secret@shop.test/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://[",
  ])("the second and the third lead no more to %s than the first", async (bad) => {
    const hosts = { "inside.test": ["10.0.0.5"], "half.test": [site, "::1"] };
    const second = await world(leads({ "/": "/b", "/b": bad }), hosts);
    expect(await second.read("http://shop.test/")).toBeNull();
    expect(second.hosts()).toEqual([site, site]);
    const third = await world(leads({ "/": "/b", "/b": "/c", "/c": bad }), hosts);
    expect(await third.read("http://shop.test/")).toBeNull();
    expect(third.hosts()).toEqual([site, site, site]);
  });

  it.each([
    ["cup?id=1", "http://shop.test/a/cup?id=1", false],
    ["../x", "http://shop.test/x", false],
    ["?page=2", "http://shop.test/a/b?page=2", false],
    ["//other.test/x", "http://other.test/x", false],
    ["https://other.test/x", "https://other.test/x", true],
  ])("%s starts from the page it was on", async (location, expected, secure) => {
    const { asked, read } = await world(leads({ "/a/b": location }));
    expect((await read("http://shop.test/a/b"))?.url.href).toBe(expected);
    // the port goes with the scheme
    expect(asked[1]).toMatchObject({ secure, port: secure ? 443 : 80 });
  });

  it("with letters that are not escaped leads where a browser would go", async () => {
    const { read } = await world((request, response) => {
      if (request.url !== "/") return html(request, response);
      response.socket?.end(
        Buffer.from("HTTP/1.1 302 Found\r\nLocation: /чашка\r\nContent-Length: 0\r\n\r\n"),
      );
    });
    const found = await read("http://shop.test/");
    expect(decodeURI(found?.url.pathname ?? "")).toBe("/чашка");
  });

  it("does not wait for the page that says it, and no page redirects from inside", async () => {
    const { read } = await world((request, response) => {
      if (request.url === "/")
        response.writeHead(302, { location: "/b" }).write("x".repeat(70_000));
      else html(request, response);
    });
    expect(await read("http://shop.test/")).not.toBeNull();
    await allClosed();
    const inPage = await world(
      send(
        { "content-type": "text/html" },
        '<meta http-equiv="refresh" content="0;url=http://other.test/">',
      ),
    );
    await inPage.read("http://shop.test/");
    expect(inPage.asked).toHaveLength(1);
  });
});

describe("the time limit", () => {
  const never = () => new Promise<string[]>(() => undefined);
  const drip = (socket: net.Socket, first: string, each: string) => {
    socket.write(first);
    const timer = setInterval(() => socket.write(each), 20);
    socket.on("close", () => clearInterval(timer));
  };

  it("is one of five seconds, whatever is slow, and every connection is closed at its end", async () => {
    const clock = hurry();
    const start = Date.now();
    const headers = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n";
    const cases = await Promise.all([
      world(() => undefined, {}, { raw: true }),
      world((socket: net.Socket) => drip(socket, headers, "X-More: 1\r\n"), {}, { raw: true }),
      world(
        (socket: net.Socket) => drip(socket, `${headers}Content-Length: 99999\r\n\r\n`, "x"),
        {},
        { raw: true },
      ),
      // endless notes that an answer is coming
      world(
        (socket: net.Socket) => drip(socket, "", "HTTP/1.1 102 Processing\r\n\r\n"),
        {},
        {
          raw: true,
        },
      ),
      world((_request, response) => {
        response.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
        response.write(gzipSync(cup).subarray(0, 12));
      }),
      world(leads({ "/": "http://slow.test/" }), { "slow.test": never }),
      // each step alone is quick enough
      world((request, response) => {
        setTimeout(() => leads({ "/": "/b", "/b": "/c", "/c": "/d" })(request, response), 180);
      }),
    ]);
    expect(await Promise.all(cases.map(({ read }) => read("http://shop.test/")))).toEqual(
      cases.map(() => null),
    );
    const took = Date.now() - start;
    expect(took).toBeGreaterThan(400);
    expect(took).toBeLessThan(1500);
    // one clock for each link, not one for each step
    expect(clock.mock.calls).toEqual(cases.map(() => [5000]));
    await allClosed();
  });

  it("holds for a server that wants to talk in another way", async () => {
    hurry();
    const { read } = await world(
      (socket: net.Socket) => {
        socket.write(
          "HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: upgrade\r\n\r\n",
        );
      },
      {},
      { raw: true },
    );
    const late = new Promise((resolve) => setTimeout(resolve, 1000, "no answer at all"));
    expect(await Promise.race([read("http://shop.test/"), late])).toBeNull();
    await allClosed();
  });

  it("holds when a name is found, or not found, only after it", async () => {
    hurry();
    const later = (answer: () => string[]) => async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
      return answer();
    };
    const { asked, read } = await world(html, {
      "late.test": later(() => [site]),
      "lost.test": later(() => {
        throw new Error("no answer");
      }),
    });
    expect(await Promise.all([read("http://late.test/"), read("http://lost.test/")])).toEqual([
      null,
      null,
    ]);
    // the late failure is nobody's any more, and must not end the process
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(asked).toEqual([]);
  });

  // The clock cannot stop work that never lets go of the thread, and all requests share it.
  it("holds for making sense of the page: badly nested tags do not stop the server", () => {
    const page = "<b>".repeat(60_000) + "</i>".repeat(60_000);
    expect(page.length).toBeLessThan(megabyte / 2);
    const start = performance.now();
    productFacts(page, new URL("http://shop.test/"));
    expect(performance.now() - start).toBeLessThan(1000);
  }, 60_000);
});

describe("the size limit", () => {
  const type = { "content-type": "text/html" };
  const sizeOf = (page: { html: string } | null) => Buffer.byteLength(page?.html ?? "");

  it.each([
    ["gzip", gzipSync],
    ["br", brotliCompressSync],
  ])("a bomb in %s is let off at one megabyte", async (encoding, pack) => {
    const bomb = pack(Buffer.concat([Buffer.from(cup), Buffer.alloc(60 * megabyte, " ")]));
    expect(bomb.length).toBeLessThan(megabyte / 10);
    const { read } = await world(send({ ...type, "content-encoding": encoding }, bomb));
    const page = await read("http://shop.test/");
    expect(sizeOf(page)).toBe(megabyte);
    expect(page?.html.startsWith(cup)).toBe(true);
    await allClosed();
  });

  it("an endless page is broken off soon after the first megabyte", async () => {
    let sent = 0;
    const { read } = await world((_request, response) => {
      response.writeHead(200, type).write(cup);
      const more = () => {
        while (!response.destroyed) {
          sent += 65_536;
          if (!response.write("x".repeat(65_536))) return void response.once("drain", more);
        }
      };
      more();
    });
    expect(sizeOf(await read("http://shop.test/"))).toBe(megabyte);
    await allClosed();
    // what the system had already taken is lost, a second page of it is not sent
    expect(sent).toBeLessThan(20 * megabyte);
  });

  it("holds for a page that packs into almost nothing less", async () => {
    // letters in no order, so the packed page is itself longer than the limit
    let seed = 1;
    const noise = Buffer.from(
      Array.from({ length: 3 * megabyte }, () => {
        seed = (seed * 48_271) % 2_147_483_647;
        return seed % 256;
      }),
    );
    const { read } = await world(send({ ...type, "content-encoding": "gzip" }, gzipSync(noise)));
    const page = await read("http://shop.test/");
    // letters outside ASCII take more bytes once they are text
    expect(page?.html.length ?? 0).toBeLessThanOrEqual(megabyte);
  });

  it("is not a matter of what the page says its length is", async () => {
    const lying = (length: number, body: string) =>
      world(
        (socket: net.Socket) => {
          socket.end(
            `HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${length}\r\n\r\n${body}`,
          );
        },
        {},
        { raw: true },
      );
    // it ended before its end, so nobody knows what it would have said
    expect(await (await lying(megabyte, cup)).read("http://shop.test/")).toBeNull();
    expect((await (await lying(7, cup)).read("http://shop.test/"))?.html).toBe("<title>");
    expect(await (await lying(0, cup)).read("http://shop.test/")).toMatchObject({ html: "" });
    const large = await lying(9 * megabyte, cup + "x".repeat(2 * megabyte));
    expect(sizeOf(await large.read("http://shop.test/"))).toBe(megabyte);
  });

  it("may cut a letter in two", async () => {
    const { read } = await world(send(type, `x${"Я".repeat(megabyte)}`));
    const page = await read("http://shop.test/");
    expect(page?.html.slice(0, 3)).toBe("xЯЯ");
    expect(page?.html.length).toBeLessThanOrEqual(megabyte / 2 + 1);
  });

  it.each([
    ["deflate", deflateSync(cup)],
    ["gzip", gzipSync(cup).subarray(0, 20)],
    ["br", Buffer.from("not packed")],
    ["br", Buffer.alloc(0)],
    ["gzip, br", brotliCompressSync(gzipSync(cup))],
    ["__proto__", Buffer.from(cup)],
  ])("a page packed badly as %s is no page", async (encoding, body) => {
    const { read } = await world(send({ ...type, "content-encoding": encoding }, body));
    expect(await read("http://shop.test/")).toBeNull();
    await allClosed();
  });
});

describe("what counts as a page", () => {
  it.each([
    ["TEXT/HTML", true],
    ["text/html;charset=nonsense", true],
    ["application/xhtml+xml; charset=UTF-8", true],
    ["text/plain", false],
    ["text/html5", false],
    ["x/text/html", false],
    ["application/xml", false],
    ["image/svg+xml", false],
    ["application/octet-stream; name=text/html", false],
    ["multipart/x-mixed-replace; boundary=a", false],
    ["", false],
  ])("%j: %s", async (contentType, isPage) => {
    const { read } = await world(send({ "content-type": contentType }, cup));
    expect((await read("http://shop.test/")) !== null).toBe(isPage);
  });

  it.each([201, 203, 204, 206, 401, 403, 410, 418, 429, 503])("not one of %s", async (status) => {
    const { read } = await world(send({ "content-type": "text/html" }, cup, status));
    expect(await read("http://shop.test/")).toBeNull();
  });

  it.each([
    ["nothing", ""],
    ["another protocol", "SSH-2.0-OpenSSH_9.6\r\n"],
    ["a broken head", "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n"],
    ["a broken number", "HTTP/1.1 999999 ?\r\n\r\n"],
    [
      "two lengths",
      `HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 1\r\nContent-Length: 5\r\n\r\n${cup}`,
    ],
    [
      "a broken chunk",
      "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nTransfer-Encoding: chunked\r\n\r\nzz\r\nx",
    ],
    ["a huge head", `HTTP/1.1 200 OK\r\nX-Long: ${"x".repeat(200_000)}\r\n\r\n`],
  ])("not %s, which ends quickly and harms nothing", async (_name, answer) => {
    const { read } = await world((socket: net.Socket) => socket.end(answer), {}, { raw: true });
    const start = Date.now();
    expect(await read("http://shop.test/")).toBeNull();
    expect(Date.now() - start).toBeLessThan(1000);
    await allClosed();
  });

  it("not a connection that breaks, at any moment", async () => {
    const head = "HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: 999\r\n\r\n";
    for (const before of ["", "HTTP/1.1 200", head, head + cup, head.replace("200", "302")]) {
      const { read } = await world(
        (socket: net.Socket) => {
          socket.once("data", () => {
            if (before) socket.write(before, () => socket.resetAndDestroy());
            else socket.resetAndDestroy();
          });
        },
        {},
        { raw: true },
      );
      expect(await read("http://shop.test/")).toBeNull();
    }
    const nobody = new PageReader({
      resolve: async () => [{ address: site }],
      // a port on which nothing listens
      request: (_secure, options) => http.request({ ...options, host: "127.0.0.1", port: 1 }),
    });
    expect(await nobody.read("http://shop.test/")).toBeNull();
  });

  it("read in any letters, and never fails over them", async () => {
    const letters = { "content-type": "text/html; charset=utf-16le" };
    const { read } = await world(send(letters, Buffer.from(`\ufeff${cup}`, "utf16le")));
    expect((await read("http://shop.test/"))?.html).toBe(cup);
    for (const charset of ["replacement", "iso-2022-kr", "utf-7", '"windows-1251', "", "a;b"]) {
      const odd = await world(send({ "content-type": `text/html; charset=${charset}` }, "<b>cup"));
      expect((await odd.read("http://shop.test/"))?.html).toBe("<b>cup");
    }
    const broken = await world(
      send({ "content-type": "text/html" }, Buffer.from([0x3c, 0xff, 0xc0, 0x80, 0x00])),
    );
    expect(await broken.read("http://shop.test/")).not.toBeNull();
  });
});

describe("what a hostile page says", () => {
  const url = new URL("https://shop.test/cups/1");
  const facts = (text: string) => productFacts(text, url);
  const data = (text: string) => `<script type="application/ld+json">${text}</script>`;
  const product = (values: object) => data(JSON.stringify({ "@type": "Product", ...values }));
  const nothing = { title: null, imageUrl: null, price: null };

  it.each([
    ["an object that cannot be text", '{"@type":{"toString":1},"name":"x"}'],
    ["a list that cannot be text", '{"@type":[["Thing",{"toString":null}]]}'],
    ["a type nested too deep", `{"@type":${"[".repeat(50_000)}${"]".repeat(50_000)}}`],
  ])("a type that is %s is passed over", (_name, text) => {
    expect(facts(data(text))).toEqual(nothing);
  });

  it("odd data gives nothing, and what stands beside it still counts", () => {
    const odd = [
      '{"@type":"Product","name":{"toString":1},"image":{"url":{"url":"x"}},"offers":[[]]}',
      '{"@type":"Product","name":7,"image":[null,7,{}],"offers":{"price":{},"priceCurrency":[]}}',
      '{"@type":"Product","offers":{"priceSpecification":[null,[],"x"]}}',
      '{"@graph":null}',
      '{"@graph":{"@graph":{"@type":"Product"}}}',
      '{"__proto__":{"@type":"Product","name":"x"}}',
      '{"@type":"ProductGroup","name":"x"}',
      "[".repeat(200_000),
      `${"[".repeat(200_000)}${"]".repeat(200_000)}`,
      "NaN",
      "",
      "<!--",
      "\u0000",
    ];
    for (const text of odd) expect(facts(data(text))).toEqual(nothing);
    expect(facts(odd.map(data).join("") + cup).title).toBe("Чашка");
  });

  it.each([
    "javascript:alert(1)",
    " JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "vbscript:x",
    "file:///etc/passwd",
    "blob:https://shop.test/1",
    "ftp://shop.test/a.jpg",
    "about:blank",
    "http://",
    "https://shop.test:99999/a.jpg",
    `https://shop.test/${"a".repeat(2100)}`,
  ])("no photo comes from %j, by any of the ways to name one", (image) => {
    const attribute = image.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    for (const page of [
      `<meta property="og:image" content="${attribute}">`,
      `<meta name="twitter:image" content="${attribute}">`,
      `<link itemprop="image" content="${attribute}">`,
      product({ image }),
      product({ image: [{ contentUrl: image }] }),
    ]) {
      expect(facts(page).imageUrl).toBeNull();
    }
    // and the next one that is good is taken
    expect(facts(product({ image: [image, "/good.jpg"] })).imageUrl).toBe(
      "https://shop.test/good.jpg",
    );
  });

  it("hidden, turning and control characters are gone from a title", () => {
    const said = "Ча\u0000шка\u202e\u2066 \u200b\ufeffси\u00adня\u0007\r\n\u2028 нова\u2069";
    for (const page of [
      product({ name: said }),
      `<meta property="og:title" content="${said}">`,
      `<title>${said}</title>`,
    ]) {
      expect(facts(page).title).toMatch(/^Ча\s?шка\s{1,2}синя нова$/);
    }
    expect(facts("<title>&lt;img src=x onerror=alert(1)&gt;</title>").title).toBe(
      "<img src=x onerror=alert(1)>",
    );
  });

  const flag = "\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}";
  it.each([
    ["very long", "x".repeat(megabyte / 2)],
    ["joined emoji", "👨‍👩‍👧".repeat(200)],
    ["flags", flag.repeat(100)],
    ["cut before a space", `${"a".repeat(119)} b`],
    ["cut inside an emoji", `${"a".repeat(119)}\u200d👧`],
    ["an emoji after many spaces", `${" ".repeat(999)}😀`],
    ["marks before a letter", `${"\u0301".repeat(130)}x`],
    ["joiners before a letter", `${"\u200d".repeat(1200)}x`],
    ["half an emoji", "\ud83d cup"],
    ["a letter that looks like nothing", "\u3164"],
  ])("a title of this kind can be saved: %s", (_name, name) => {
    const { title } = facts(product({ name }));
    expect(createItemSchema.shape.title.safeParse(title ?? "Чашка").success).toBe(true);
  });

  it("so can a photo and a price", () => {
    const images = ["/a b.jpg", "//cdn.test/ї.jpg?a=1&b=<2>", "?x", `/${"ї".repeat(300)}`, " /a "];
    const prices = ["0.01", "21474836.47", "1299.50", 0.29, "9".repeat(8)];
    for (const [index, image] of images.entries()) {
      const offers = { price: prices[index], priceCurrency: "UAH" };
      const found = facts(product({ name: "Чашка", image, offers }));
      expect(found.imageUrl).not.toBeNull();
      expect(found.price === null).toBe(index === 4);
      expect(linkPreviewSchema.parse(found)).toEqual(found);
      expect(createItemSchema.parse(found)).toEqual(found);
    }
  });

  describe("about a price", () => {
    const price = (amount: unknown, currency: unknown = "UAH") =>
      facts(product({ offers: { price: amount, priceCurrency: currency } })).price;

    it.each([
      ["NaN"],
      ["Infinity"],
      ["1e400"],
      ["1e3"],
      [1e21],
      [1e-7],
      ["0x10"],
      ["٣٠"],
      ["½"],
      ["1/2"],
      ["12:30"],
      [""],
      [true],
      [null],
      [[100]],
      ["0.00"],
      ["0.001"],
      ["100–200"],
      ["від 100 до 200"],
      ["21474836.48"],
    ])("%j says nothing", (amount) => {
      expect(price(amount)).toBeNull();
    });

    // "a wrong price is worse than none"
    it.each([["-5"], [-5], ["−5.00"], ["-20%"], ["-₴5"]])(
      "%j is below nothing, so it is none",
      (amount) => {
        expect(price(amount)).toBeNull();
      },
    );

    it("is never the beginning of a longer number", () => {
      expect(price(`${"Ціна лише сьогодні ".repeat(2)}1299.00`)?.minor ?? 129900).toBe(129900);
    });

    it.each([
      ["UAH ", 100],
      ["\u20b4", null],
      ["ZZZ", null],
      ["", null],
      ["UAH,USD", null],
      ["__proto__", null],
      [980, null],
      [null, null],
      [["UAH"], null],
    ])("in %j", (currency, minor) => {
      expect(price("1", currency)?.minor ?? null).toBe(minor);
    });

    it.each([
      ["1299.50", "KWD", 1299500],
      ["1299.500", "KWD", 1299500],
      ["1299", "JPY", 1299],
      ["1299.50", "JPY", null],
      // shops write the zeros also where a currency has none
      ["1299.00", "JPY", 1299],
      ["1,299,000", "JPY", 1299000],
    ])("%s %s has as many digits after the point as the currency", (amount, currency, minor) => {
      expect(price(amount, currency)?.minor ?? null).toBe(minor);
    });
  });
});
