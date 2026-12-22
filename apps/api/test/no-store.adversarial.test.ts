import "reflect-metadata";
import { request } from "node:http";
import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Redirect,
  UseGuards,
  type CanActivate,
  type INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { Public } from "../src/modules/auth/decorators.js";

class DenyGuard implements CanActivate {
  canActivate() {
    return false;
  }
}

@Controller("probe")
@Public()
class ProbeController {
  @Get("crash")
  crash() {
    throw new Error("unexpected");
  }

  @Get("rejected")
  rejected(): Promise<never> {
    return Promise.reject(new Error("unexpected"));
  }

  @Get("guarded")
  @UseGuards(DenyGuard)
  guarded() {
    return {};
  }

  @Get("number/:id")
  number(@Param("id", ParseIntPipe) id: number) {
    return { id };
  }

  // a permanent redirect is cacheable by default, so it needs no-store as much as a body does
  @Get("moved")
  @Redirect("/api/health", 301)
  moved() {
    return { url: "/api/health" };
  }

  @Post()
  create() {
    return {};
  }
}

// headers that a CDN or an older cache honors besides Cache-Control
const otherCacheHeaders = [
  "expires",
  "cdn-cache-control",
  "vercel-cdn-cache-control",
  "surrogate-control",
];

const expectNotStored = (header: (name: string) => string | null) => {
  // a second Cache-Control header (say "public, max-age=60") would arrive joined with a comma
  expect(header("cache-control")).toBe("no-store");
  for (const name of otherCacheHeaders) expect(header(name), name).toBeNull();
};

let app: INestApplication;
let base: string;

// fetch normalizes the request target, so odd targets go out byte for byte through node:http
const raw = (target: string) =>
  new Promise<{ status: number; header: (name: string) => string | null }>((resolve, reject) => {
    const { hostname, port } = new URL(base);
    const outgoing = request({ host: hostname, port, path: target, agent: false }, (incoming) => {
      incoming.resume();
      incoming.on("end", () => {
        resolve({
          status: incoming.statusCode ?? 0,
          header: (name) => {
            const value = incoming.headers[name];
            return value === undefined ? null : String(value);
          },
        });
      });
    });
    outgoing.on("error", reject);
    outgoing.end();
  });

beforeAll(async () => {
  // nothing listens here, so the database check answers 503
  vi.stubEnv("DATABASE_URL", "postgresql://nobody:nothing@127.0.0.1:1/none");
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  }).compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
});

afterAll(async () => {
  await app.close();
  vi.unstubAllEnvs();
});

describe("no-store on odd API paths", () => {
  it.each([
    "/api/",
    "/api?x=1",
    "/api/?x=1",
    "/api/health?x=1",
    "/api/health/",
    "/API/health",
    "/Api/Health/DB",
    "/api//health",
    "/api/health//db",
    "/api/health%2Fdb",
    "/api/%68%65%61%6C%74%68",
    "/api/%E0%A4%A",
    "/api/probe/number/%E0%A4%A",
    `/api/${"a".repeat(8000)}`,
    `/api/health?q=${"a".repeat(8000)}`,
  ])("GET %s may not be stored", async (path) => {
    const response = await fetch(`${base}${path}`);

    expectNotStored((name) => response.headers.get(name));
  });

  it.each(["/api/../health", "/api/./health"])(
    "a raw target %s may not be stored",
    async (target) => {
      const response = await raw(target);

      expectNotStored(response.header);
    },
  );

  it("an absolute-form target may not be stored", async () => {
    const response = await raw(`${base}/api/health`);

    expectNotStored(response.header);
  });
});

describe("no-store on other methods and conditional requests", () => {
  it.each([
    ["OPTIONS", "/api/health"],
    ["PATCH", "/api/health"],
    ["PUT", "/api/no-such-route"],
    ["HEAD", "/api/no-such-route"],
  ])("%s %s may not be stored", async (method, path) => {
    const response = await fetch(`${base}${path}`, { method });

    expectNotStored((name) => response.headers.get(name));
  });

  it("a revalidation answer may not be stored", async () => {
    const response = await fetch(`${base}/api/health`, { headers: { "if-none-match": "*" } });

    expectNotStored((name) => response.headers.get(name));
  });
});

describe("no-store on failures inside and around a handler", () => {
  it.each([
    ["/api/probe/crash", 500],
    ["/api/probe/rejected", 500],
    ["/api/probe/guarded", 403],
    ["/api/probe/number/abc", 400],
    ["/api/probe/moved", 301],
  ])("GET %s (%i) may not be stored", async (path, status) => {
    const response = await fetch(`${base}${path}`, { redirect: "manual" });

    expect(response.status).toBe(status);
    expectNotStored((name) => response.headers.get(name));
  });
});

describe("no-store on a body refused before any handler runs", () => {
  it.each([
    ["malformed JSON", "application/json", "{", 400],
    ["JSON over the size limit", "application/json", `{"x":"${"x".repeat(2 * 1024 * 1024)}"}`, 413],
    ["an unsupported charset", "application/json; charset=utf-7", "{}", null],
  ])("POST with %s may not be stored", async (_label, contentType, body, status) => {
    const response = await fetch(`${base}/api/probe`, {
      method: "POST",
      headers: { "content-type": contentType },
      body,
    });

    if (status !== null) expect(response.status).toBe(status);
    expectNotStored((name) => response.headers.get(name));
  });
});
