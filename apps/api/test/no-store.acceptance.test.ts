import "reflect-metadata";
import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Post,
  UnauthorizedException,
  type INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { Public } from "../src/modules/auth/decorators.js";
import { Database } from "../src/database/database.js";

// T005b acceptance: every /api response, success or error, says it may not be stored (FR-042).
// This controller exists only in the test module, to have routes that throw.
@Controller("acceptance-probe")
@Public()
class AcceptanceProbeController {
  @Get("unauthorized")
  unauthorized() {
    throw new UnauthorizedException();
  }

  @Get("forbidden")
  forbidden() {
    throw new ForbiddenException();
  }

  @Get("crash")
  crash() {
    throw new Error("unexpected");
  }

  @Post("echo")
  @HttpCode(200)
  echo(@Body() body: unknown) {
    return { body };
  }

  @Post("empty")
  @HttpCode(204)
  empty() {
    return undefined;
  }
}

let app: INestApplication;
let base: string;

beforeAll(async () => {
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [AcceptanceProbeController],
  })
    .overrideProvider(Database)
    .useValue({ ping: () => Promise.reject(new Error("database is down")) })
    .compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

const expectNoStore = (response: Response) => {
  expect(response.headers.get("cache-control")).toBe("no-store");
};

describe("no-store on every /api response, acceptance", () => {
  it.each([
    ["GET", "/api/health", 200],
    ["GET", "/api/health/", 200],
    ["GET", "/api/health?probe=1", 200],
    ["GET", "/api/health/db", 503],
    ["HEAD", "/api/health/db", 503],
    ["GET", "/api/acceptance-probe/unauthorized", 401],
    ["HEAD", "/api/acceptance-probe/unauthorized", 401],
    ["GET", "/api/acceptance-probe/forbidden", 403],
    ["GET", "/api/acceptance-probe/crash", 500],
    ["POST", "/api/acceptance-probe/empty", 204],
    ["GET", "/api/unknown/deeper/route", 404],
    ["HEAD", "/api/unknown", 404],
    ["PUT", "/api/health/db", 404],
    ["PATCH", "/api/acceptance-probe/forbidden", 404],
  ])("%s %s (%i)", async (method, path, status) => {
    const response = await fetch(`${base}${path}`, { method });

    expect(response.status).toBe(status);
    expectNoStore(response);
  });

  it("HEAD answers with the same header as GET and no body", async () => {
    const response = await fetch(`${base}/api/health`, { method: "HEAD" });

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
    expectNoStore(response);
  });

  it.each(["/api/health", "/api/health/db", "/api/acceptance-probe/echo", "/api/unknown"])(
    "OPTIONS %s",
    async (path) => {
      const response = await fetch(`${base}${path}`, {
        method: "OPTIONS",
        headers: { Origin: "https://example.com", "Access-Control-Request-Method": "POST" },
      });

      expect(response.status).toBeLessThan(500);
      expectNoStore(response);
    },
  );

  it("POST with a JSON body", async () => {
    const response = await fetch(`${base}/api/acceptance-probe/echo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Test" }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ body: { name: "Test" } });
    expectNoStore(response);
  });

  it("a 304 for a repeated GET keeps the header", async () => {
    const first = await fetch(`${base}/api/health`);
    const etag = first.headers.get("etag");
    expect(etag).not.toBeNull();

    const repeated = await fetch(`${base}/api/health`, {
      headers: { "If-None-Match": etag ?? "" },
    });

    expectNoStore(repeated);
  });

  // the body parser runs before any middleware, so its errors are the easiest to miss
  it("a malformed JSON body (400)", async () => {
    const response = await fetch(`${base}/api/acceptance-probe/echo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{ not json",
    });

    expect(response.status).toBe(400);
    expectNoStore(response);
  });

  it("a body over the size limit (413)", async () => {
    const response = await fetch(`${base}/api/acceptance-probe/echo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "x".repeat(200_000) }),
    });

    expect(response.status).toBe(413);
    expectNoStore(response);
  });
});
