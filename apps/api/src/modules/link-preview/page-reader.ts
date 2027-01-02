import { Inject, Injectable } from "@nestjs/common";
import { Resolver } from "node:dns/promises";
import http, { type ClientRequest, type IncomingMessage } from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { PassThrough, type Duplex } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress, createGunzip } from "node:zlib";
import { isPublicAddress } from "./public-address.js";

const timeoutMs = 5000;
const maxRedirects = 3;
const maxBytes = 1024 * 1024;
const ports = new Set(["", "80", "443"]);

const headers = {
  accept: "text/html,application/xhtml+xml",
  "accept-encoding": "gzip, br",
  "accept-language": "uk,en;q=0.8",
  "user-agent": "Mozilla/5.0 (compatible; present link preview)",
};

/** The two ways out of this machine, so that a test can stand in for the internet. */
export interface Network {
  /** Every address of a host; asking ends with the signal. */
  resolve(host: string, signal?: AbortSignal): Promise<{ address: string }[]>;
  /** Starts a request; `options.host` is always an address, never a name. */
  request(secure: boolean, options: https.RequestOptions): ClientRequest;
}
export const NETWORK = Symbol("NETWORK");
/** The name servers are those of this machine, unless a test has its own. */
export const internet = (nameServers?: string[]): Network => ({
  resolve: (host, signal) => lookUp(host, signal, nameServers),
  request: (secure, options) => (secure ? https : http).request(options),
});

/**
 * Asks the name servers itself. `dns.lookup` would hold one of the four threads that everything in
 * Node shares for as long as a server stays silent, and cannot be stopped.
 */
async function lookUp(host: string, signal?: AbortSignal, nameServers?: string[]) {
  const resolver = new Resolver();
  if (nameServers) resolver.setServers(nameServers);
  signal?.addEventListener("abort", () => resolver.cancel(), { once: true });
  // most names have addresses of one kind only, and asking for the other is an error
  const answers = await Promise.allSettled([resolver.resolve4(host), resolver.resolve6(host)]);
  return answers
    .flatMap((answer) => (answer.status === "fulfilled" ? answer.value : []))
    .map((address) => ({ address }));
}

interface Page {
  /** Where it was found in the end, which relative addresses in it start from. */
  url: URL;
  html: string;
}

/**
 * Reads a page that a user named, without letting them reach anything but the public web
 * (FR-030). Whatever goes wrong the answer is the same, so it tells nothing about a network.
 */
@Injectable()
export class PageReader {
  constructor(@Inject(NETWORK) private readonly network: Network) {}

  /** Null for a page that is refused, slow, not there or not a page. */
  async read(address: string): Promise<Page | null> {
    // one clock for everything: names, redirects and a body that trickles
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      return await this.follow(new URL(address), signal);
    } catch {
      return null;
    }
  }

  private async follow(start: URL, signal: AbortSignal): Promise<Page | null> {
    let url = start;
    for (let redirects = 0; redirects <= maxRedirects; redirects += 1) {
      const response = await this.get(url, signal);
      try {
        const next = nextOf(response, url);
        if (!next) return isPage(response) ? { url, html: await htmlOf(response, signal) } : null;
        url = next;
      } finally {
        // the rest is not wanted, and the connection is never used again
        response.destroy();
      }
    }
    return null;
  }

  /** Connects to the very address that was judged, so a name cannot change in between. */
  private async get(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
    if (!isWebAddress(url)) throw new Error("not an address to open");
    const name = url.hostname.replace(/^\[|\]$/g, "");
    const host = isIP(name) ? name : await this.addressOf(name, signal);
    if (!isPublicAddress(host)) throw new Error("not a public address");

    const secure = url.protocol === "https:";
    const { promise, resolve, reject } = Promise.withResolvers<IncomingMessage>();
    this.network
      .request(secure, {
        host,
        port: url.port || (secure ? 443 : 80),
        path: url.pathname + url.search,
        // the certificate must be the site's own, though we connect by address
        ...(host !== name && { servername: name }),
        headers: { ...headers, host: url.host },
        // no shared connections, and nobody's proxy
        agent: false,
        signal,
      })
      .on("response", resolve)
      .on("error", reject)
      // a server that answers with another protocol ends in neither of the two
      .on("close", () => reject(new Error("closed without an answer")))
      .end();
    return promise;
  }

  /** One address of a host, refused when any of them is not public: which one is luck. */
  private async addressOf(host: string, signal: AbortSignal): Promise<string> {
    const found = await inTime(this.network.resolve(host, signal), signal);
    const addresses = found.map(({ address }) => address);
    // servers without IPv6 are common, sites without IPv4 are not
    const chosen = addresses.find((address) => isIP(address) === 4) ?? addresses[0];
    if (!chosen || !addresses.every(isPublicAddress)) throw new Error("not a public host");
    return chosen;
  }
}

const isWebAddress = ({ protocol, port, username, password }: URL) =>
  /^https?:$/.test(protocol) && ports.has(port) && !username && !password;

/** Waits for no longer than the signal allows, whatever the work does with it. */
function inTime<Value>(work: Promise<Value>, signal: AbortSignal): Promise<Value> {
  const { promise, reject } = Promise.withResolvers<never>();
  signal.addEventListener("abort", () => reject(new Error("too slow")), { once: true });
  return Promise.race([work, promise]);
}

function nextOf({ statusCode = 0, headers }: IncomingMessage, from: URL): URL | undefined {
  if (![301, 302, 303, 307, 308].includes(statusCode) || !headers.location) return undefined;
  // header bytes arrive as Latin-1, and some sites send letters of theirs unescaped
  return new URL(Buffer.from(headers.location, "latin1").toString(), from);
}

const isPage = ({ statusCode, headers }: IncomingMessage) =>
  statusCode === 200 &&
  /^(text\/html|application\/xhtml\+xml)\b/i.test(headers["content-type"] ?? "");

function decoderFor(encoding = "identity"): Duplex {
  switch (encoding.trim().toLowerCase()) {
    case "":
    case "identity":
      return new PassThrough();
    case "gzip":
    case "x-gzip":
      return createGunzip();
    case "br":
      return createBrotliDecompress();
    default:
      throw new Error("not an encoding that was asked for");
  }
}

/** The first megabyte: what a page says about itself comes early. */
async function htmlOf(response: IncomingMessage, signal: AbortSignal): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  const collect = async (source: AsyncIterable<Buffer>) => {
    for await (const chunk of source) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= maxBytes) return;
    }
  };
  const decoder = decoderFor(response.headers["content-encoding"]);
  await pipeline(response, atMost, decoder, collect, { signal }).catch((error: unknown) => {
    // stopping early breaks off the steps before, which is what was wanted
    if (size < maxBytes) throw error;
  });
  return textOf(Buffer.concat(chunks).subarray(0, maxBytes), response.headers["content-type"]);
}

/** So little can be packed into so much that the packed size needs a limit of its own. */
async function* atMost(source: AsyncIterable<Buffer>) {
  let size = 0;
  for await (const chunk of source) {
    size += chunk.length;
    if (size > maxBytes) {
      yield chunk.subarray(0, chunk.length - (size - maxBytes));
      return;
    }
    yield chunk;
  }
}

/** Older shops are not in UTF-8 and say so in a header, or in the first lines of the page. */
function textOf(bytes: Buffer, contentType = ""): string {
  const named =
    /charset\s*=\s*["']?([\w-]+)/i.exec(contentType) ??
    /<meta[^>]{0,200}charset\s*=\s*["']?([\w-]+)/i.exec(bytes.toString("latin1", 0, 1024));
  try {
    return new TextDecoder(named?.[1] ?? "utf-8").decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
