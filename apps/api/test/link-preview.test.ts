import http from "node:http";
import type { RequestOptions } from "node:https";
import type { AddressInfo } from "node:net";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { PageReader, type Network } from "../src/modules/link-preview/page-reader.js";
import { productFacts } from "../src/modules/link-preview/product-facts.js";
import { isPublicAddress } from "../src/modules/link-preview/public-address.js";

const site = "93.184.216.34";
const page = "<title>Чашка</title>";

const open: http.Server[] = [];
afterEach(() => {
  for (const server of open.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

/**
 * An internet of one local server: every address leads to it, and what was asked for is kept.
 * The reader itself is the real one, so nothing here loosens what it refuses.
 */
async function world(
  answer: http.RequestListener,
  hosts: Record<string, string[] | (() => string[])> = { "shop.test": [site] },
) {
  const server = http.createServer(answer);
  open.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const asked: (RequestOptions & { secure: boolean })[] = [];
  const network: Network = {
    async resolve(host) {
      const found = hosts[host];
      if (!found) throw new Error("ENOTFOUND");
      return (typeof found === "function" ? found() : found).map((address) => ({ address }));
    },
    request(secure, options) {
      asked.push({ ...options, secure });
      return http.request({ ...options, host: "127.0.0.1", port });
    },
  };
  return { asked, read: (url: string) => new PageReader(network).read(url) };
}

const html: http.RequestListener = (_request, response) =>
  response.setHeader("content-type", "text/html; charset=utf-8").end(page);
const redirect =
  (to: (path: string) => string | undefined): http.RequestListener =>
  (request, response) => {
    const next = to(request.url ?? "");
    if (next === undefined) return html(request, response);
    return response.writeHead(302, { location: next }).end();
  };

describe("the addresses that a link may lead to (FR-030)", () => {
  it.each([
    ["loopback", "127.0.0.1", "127.255.255.254", "::1"],
    ["private", "10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "fd00::1", "fc00::1"],
    ["link-local", "169.254.0.1", "fe80::1", "fe80::1%eth0", "febf::1"],
    ["metadata", "169.254.169.254", "100.100.100.200", "168.63.129.16", "fd00:ec2::254"],
    ["carrier-grade NAT", "100.64.0.1", "100.127.255.255"],
    ["mapped IPv4", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:8.8.8.8", "::127.0.0.1"],
    ["translated IPv4", "64:ff9b::7f00:1", "64:ff9b:1::a00:1", "2002:7f00:1::", "2001:0:1::1"],
    ["this network and broadcast", "0.0.0.0", "0.1.2.3", "255.255.255.255", "::"],
    ["multicast and reserved", "224.0.0.1", "239.1.1.1", "240.0.0.1", "ff02::1"],
    ["documentation and tests", "192.0.2.1", "198.51.100.1", "203.0.113.1", "198.18.0.1"],
    ["documentation, IPv6", "2001:db8::1", "3fff::1", "100::1"],
    ["no address at all", "", "shop.test", "127.1", "0x7f000001", "1.2.3.4.5"],
  ])("are not %s", (_name, ...addresses) => {
    expect(addresses.filter(isPublicAddress)).toEqual([]);
  });

  it("are the public ones, up to the edge of a refused range", () => {
    const addresses = [
      site,
      "9.255.255.255",
      "11.0.0.0",
      "100.63.255.255",
      "100.128.0.0",
      "126.255.255.255",
      "128.0.0.0",
      "169.253.255.255",
      "172.15.255.255",
      "172.32.0.0",
      "192.167.255.255",
      "198.17.255.255",
      "198.20.0.0",
      "223.255.255.255",
      "2606:4700::1111",
      "2a00:1450::1",
    ];
    expect(addresses.filter((address) => !isPublicAddress(address))).toEqual([]);
  });
});

describe("reading a page", () => {
  it("connects to the address that was judged and names the host", async () => {
    const { asked, read } = await world(html);
    expect(await read("https://shop.test/cup?id=1#photo")).toMatchObject({ html: page });
    expect(asked).toEqual([
      expect.objectContaining({
        secure: true,
        host: site,
        port: 443,
        servername: "shop.test",
        path: "/cup?id=1",
        headers: expect.objectContaining({ host: "shop.test" }),
      }),
    ]);
  });

  it.each([
    "ftp://shop.test/",
    "file:///etc/passwd",
    "http://shop.test:8080/",
    "https://shop.test:22/",
    "http://user:secret@shop.test/",
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://017700000001/",
    "http://127.1/",
    "http://[::1]/",
    "http://[::ffff:169.254.169.254]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://inside.test/",
    "http://half.test/",
    "http://mapped.test/",
    "http://empty.test/",
    "http://unknown.test/",
  ])("never connects for %s", async (url) => {
    const { asked, read } = await world(html, {
      "shop.test": [site],
      "inside.test": ["10.0.0.5"],
      // one of its addresses is ours: which one a connection takes is luck
      "half.test": [site, "192.168.0.1"],
      "mapped.test": ["::ffff:10.0.0.5"],
      "empty.test": [],
    });
    expect(await read(url)).toBeNull();
    expect(asked).toEqual([]);
  });

  it("asks for a name once, so it cannot change between the check and the call", async () => {
    let calls = 0;
    const { asked, read } = await world(html, {
      "rebind.test": () => ((calls += 1) === 1 ? [site] : ["127.0.0.1"]),
    });
    expect(await read("http://rebind.test/")).not.toBeNull();
    expect([calls, asked.map(({ host }) => host)]).toEqual([1, [site]]);
    // and a second look is judged anew
    expect(await read("http://rebind.test/")).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it("follows three redirects, each judged like the first address, and not a fourth", async () => {
    const steps = (last: number) =>
      redirect((path) =>
        Number(path.slice(1)) < last ? `/${Number(path.slice(1)) + 1}` : undefined,
      );
    const three = await world(steps(3));
    expect((await three.read("http://shop.test/0"))?.url.href).toBe("http://shop.test/3");
    const four = await world(steps(4));
    expect(await four.read("http://shop.test/0")).toBeNull();
    expect(four.asked).toHaveLength(4);
  });

  it.each([
    "http://127.0.0.1/",
    "http://inside.test/",
    "//inside.test/",
    "http://shop.test:6379/",
    "file:///etc/passwd",
    "gopher://shop.test/",
    "http://[::ffff:7f00:1]/",
  ])("does not follow a redirect to %s", async (location) => {
    const { asked, read } = await world(
      redirect((path) => (path === "/" ? location : undefined)),
      { "shop.test": [site], "inside.test": ["10.0.0.5"] },
    );
    expect(await read("http://shop.test/")).toBeNull();
    expect(asked).toHaveLength(1);
  });

  it("gives up after five seconds, whatever takes the time", async () => {
    const silent = await world(() => undefined);
    const trickling = await world((_request, response) => {
      response.setHeader("content-type", "text/html").write(page);
      const timer = setInterval(() => response.write(" "), 100);
      response.on("close", () => clearInterval(timer));
    });
    const lost = new PageReader({
      resolve: () => new Promise(() => undefined),
      request: () => {
        throw new Error("never asked");
      },
    });
    const start = Date.now();
    expect(
      await Promise.all([
        silent.read("http://shop.test/"),
        trickling.read("http://shop.test/"),
        lost.read("http://shop.test/"),
      ]),
    ).toEqual([null, null, null]);
    expect(Date.now() - start).toBeGreaterThan(4500);
    expect(Date.now() - start).toBeLessThan(6500);
  }, 10_000);

  it("reads one megabyte at most, counted after unpacking", async () => {
    const long = page + "x".repeat(5_000_000);
    const packed = {
      gzip: gzipSync(long),
      br: brotliCompressSync(long),
      identity: Buffer.from(long),
    };
    for (const [encoding, body] of Object.entries(packed)) {
      const { read } = await world((_request, response) =>
        response
          .writeHead(200, { "content-type": "text/html", "content-encoding": encoding })
          .end(body),
      );
      const found = await read("http://shop.test/");
      expect(Buffer.byteLength(found?.html ?? "")).toBe(1024 * 1024);
      expect(found?.html.startsWith(page)).toBe(true);
    }
  });

  it("takes only a page that is there, and only in an encoding it asked for", async () => {
    const answers: [number, http.OutgoingHttpHeaders, string | Buffer][] = [
      [404, { "content-type": "text/html" }, page],
      [500, { "content-type": "text/html" }, page],
      [200, { "content-type": "application/json" }, "{}"],
      [200, { "content-type": "image/png" }, "x"],
      [200, {}, page],
      [200, { "content-type": "text/html", "content-encoding": "zstd" }, page],
      [200, { "content-type": "text/html", "content-encoding": "gzip, gzip" }, page],
      [200, { "content-type": "text/html", "content-encoding": "gzip" }, "not gzip"],
      [302, { "content-type": "text/html" }, page],
    ];
    for (const [status, headers, body] of answers) {
      const { read } = await world((_request, response) =>
        response.writeHead(status, headers).end(body),
      );
      expect(await read("http://shop.test/")).toBeNull();
    }
  });

  it("reads pages in the encodings of older shops", async () => {
    // "Чашка" in windows-1251
    const word = Buffer.from([0xd7, 0xe0, 0xf8, 0xea, 0xe0]);
    const said = await world((_request, response) =>
      response.setHeader("content-type", "text/html; charset=windows-1251").end(word),
    );
    expect((await said.read("http://shop.test/"))?.html).toBe("Чашка");
    const inPage = await world((_request, response) =>
      response
        .setHeader("content-type", "text/html")
        .end(Buffer.concat([Buffer.from('<meta charset="windows-1251">'), word])),
    );
    expect((await inPage.read("http://shop.test/"))?.html).toContain("Чашка");
  });
});

describe("what a page says about a product (US7.1)", () => {
  const url = new URL("https://shop.test/cups/1");
  const facts = (text: string) => productFacts(text, url);
  const data = (value: unknown) =>
    `<script type="application/ld+json">${JSON.stringify(value)}</script>`;

  it("comes from the product’s own data first", () => {
    const product = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: "Чашка  ручної\nроботи",
      image: ["/img/1.jpg", "/img/2.jpg"],
      offers: { "@type": "Offer", price: "650.00", priceCurrency: "UAH" },
    };
    const page = `<title>Купити чашку</title><meta property="og:title" content="Чашка, ціна">`;
    const expected = {
      title: "Чашка ручної роботи",
      imageUrl: "https://shop.test/img/1.jpg",
      price: { minor: 65000, currency: "UAH" },
    };
    expect(facts(page + data(product))).toEqual(expected);
    expect(facts(page + data({ "@graph": [{ "@type": "WebSite" }, product] }))).toEqual(expected);
    // a price of something else on the page would be a wrong one
    const lamp = { "@type": "Product", name: "Лампа" };
    expect(facts(data({ "@graph": [lamp, product] }))).toEqual({
      title: "Лампа",
      imageUrl: null,
      price: null,
    });
    const quoted = { ...lamp, name: "Навушники &quot;Sony&quot; &amp; кейс <M> &nope;" };
    expect(facts(data(quoted))).toMatchObject({ title: 'Навушники "Sony" & кейс <M> &nope;' });
    expect(facts(page + data([product]))).toEqual(expected);
  });

  it("or from the tags for sharing, with the title of the page as the last resort", () => {
    expect(
      facts(`<svg><title>Кошик</title></svg><title>Книга &amp; закладка</title>
        <meta property="og:image" content="//cdn.test/book.jpg">
        <meta property="product:price:amount" content="1 299,50">
        <meta property="product:price:currency" content="uah">`),
    ).toEqual({
      title: "Книга & закладка",
      imageUrl: "https://cdn.test/book.jpg",
      price: { minor: 129950, currency: "UAH" },
    });
  });

  it.each([
    ["1299", "UAH", 129900],
    [1299.5, "UAH", 129950],
    ["1,299.00", "USD", 129900],
    ["1.299,00", "EUR", 129900],
    ["1 299 грн", "UAH", 129900],
    ["1299.0000", "UAH", 129900],
    ["1 299 000", "JPY", 1299000],
    // each of these could be read in two ways, or is no price
    ["1,299", "UAH", null],
    ["1.299", "EUR", null],
    ["100 - 200", "UAH", null],
    ["12.345.6", "UAH", null],
    ["0", "UAH", null],
    ["-5", "XXY", null],
    ["free", "UAH", null],
    ["99999999999", "UAH", null],
    ["1299", "гривня", null],
  ])("reads a price of %s %s as %s", (price, priceCurrency, minor) => {
    const { price: found } = facts(data({ "@type": "Product", offers: { price, priceCurrency } }));
    expect(found).toEqual(minor === null ? null : { minor, currency: priceCurrency });
  });

  it("finds the price of a range and of several offers", () => {
    const price = (offers: unknown) => facts(data({ "@type": "Product", offers })).price?.minor;
    expect(price({ lowPrice: 10, highPrice: 20, priceCurrency: "UAH" })).toBe(1000);
    expect(
      price([
        { price: 0, priceCurrency: "UAH" },
        { price: 7, priceCurrency: "UAH" },
      ]),
    ).toBe(700);
    expect(price({ priceSpecification: [{ price: 5, priceCurrency: "UAH" }] })).toBe(500);
  });

  it("takes nothing that could not be saved, and is not upset by broken pages", () => {
    const nothing = { title: null, imageUrl: null, price: null };
    expect(facts("")).toEqual(nothing);
    expect(facts('<title>\u200b</title><script type="application/ld+json">{oops</script>')).toEqual(
      nothing,
    );
    expect(facts('<meta property="og:image" content="javascript:alert(1)">')).toEqual(nothing);
    expect(facts('<meta property="og:image" content="data:image/png;base64,AAAA">')).toEqual(
      nothing,
    );
    expect(facts(data(null) + data(1) + data([[[]]]) + data({ "@type": "Product" }))).toEqual(
      nothing,
    );
    expect(facts(`<title>${"Я".repeat(500)}`).title).toHaveLength(120);
  });
});
